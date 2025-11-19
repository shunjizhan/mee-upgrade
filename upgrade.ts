import { getMEEVersion, MEEVersion } from '@biconomy/abstractjs';
import * as dotenv from 'dotenv';
import { encodeFunctionData, formatUnits, Hex, parseAbi, type Address } from 'viem';

import { checkNexusInfo, getUpgradeInitData, setupContext } from './utils';

dotenv.config();

/* ====================================================================== */
/*                           INLINED CONSTANTS                            */
/* ====================================================================== */

const chainId = 8453 as const;   // base
const USDC_BASE: Address = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';    // fee token

const NEW_MEE_VERSION = MEEVersion.V2_1_0;
const OLD_MEE_VERSION = MEEVersion.V2_0_0;

/* ====================================================================== */
/*                              MAIN LOGIC                                */
/* ====================================================================== */

/**
 * Upgrade v2.0.0 Nexus to v2.1.0 using pure SDK (no API calls)
 */
async function upgrade(): Promise<void> {
  console.log('\n' + '='.repeat(60));
  console.log('Upgrade: v2.0.0 → v2.1.0');
  console.log('='.repeat(60));

  /* ----------------------------- setup context ----------------------------- */
  const { publicClient, meeClient, mcNexus, nexusAddress, ownerAddress } = await setupContext({
    chainId,
    currentVersion: OLD_MEE_VERSION, // Use v2.0.0 config for current deployed version
  });

  /* ----------------------------- check nexus version ----------------------------- */
  console.log('⏳ Checking current Nexus version...');

  const nexusInfo = await checkNexusInfo(publicClient, nexusAddress, NEW_MEE_VERSION);

  if (nexusInfo.version !== OLD_MEE_VERSION) {
    throw new Error(`Nexus account is not v2.0.0, found: ${nexusInfo.version}`);
  }

  if (!nexusInfo.isUpgradeNeeded) {
    throw new Error('Nexus account does not need upgrade (already v2.1.0 or higher)');
  }

  console.log(`✅ Current version: ${nexusInfo.version}\n`);

  /* ----------------------------- get v2.1.0 configuration ----------------------------- */
  console.log('⏳ Getting v2.1.0 configuration...');

  const newVersionConfig = getMEEVersion(NEW_MEE_VERSION);
  const newImplAddr = newVersionConfig.implementationAddress;
  const bootstrapAddress = newVersionConfig.bootStrapAddress;

  console.log(`✅ v2.1.0 implementation: ${newImplAddr}\n`);

  /* ----------------------------- prepare initData with validator initialization ----------------------------- */
  console.log('⏳ Preparing initData for validator initialization...');

  const upgradeInitData = getUpgradeInitData(ownerAddress, bootstrapAddress);

  console.log('✅ initData prepared\n');

  /* ----------------------------- build upgrade instruction ----------------------------- */
  console.log('⏳ Building upgradeToAndCall instruction...');

  const upgradeAbi = parseAbi(['function upgradeToAndCall(address newImplementation, bytes data)']);

  // Build composable instruction to upgrade Nexus
  const instructions = await mcNexus.buildComposable({
    type: 'default',
    data: {
      to: nexusAddress,
      functionName: 'upgradeToAndCall',
      args: [newImplAddr, upgradeInitData], // Properly initialized v2.1.0 with new validator
      abi: upgradeAbi,
      chainId,
    },
  });

  console.log(`✅ Built ${instructions.length} instruction(s)\n`);

  /* ----------------------------- get fusion quote from MEE ----------------------------- */
  console.log('⏳ Getting fusion quote from MEE node...');

  const triggerAmount = 1n;
  const quote = await meeClient.getFusionQuote({
    instructions,
    trigger: {
      tokenAddress: USDC_BASE,
      chainId,
      amount: triggerAmount,
    },
    feeToken: {
      address: USDC_BASE,
      chainId,
    },
    simulation: {
      simulate: true,
    },
  });

  const feeFormatted = formatUnits(BigInt(quote.quote.paymentInfo.tokenWeiAmount), 6);
  console.log(`✅ Fee: ${feeFormatted} USDC\n`);

  /* ----------------------------- execute fusion quote via SDK ----------------------------- */
  console.log('⏳ Executing upgrade via SDK...');

  const { hash: supertxHash } = await meeClient.executeFusionQuote({
    fusionQuote: quote,
  });

  console.log(`✅ Supertx sent: ${supertxHash}`);
  console.log(`   MEE scan: https://meescan.biconomy.io/details/${supertxHash}\n`);

  /* ----------------------------- wait for completion ----------------------------- */
  console.log('⏳ Waiting for upgrade to complete...');

  const receipt = await meeClient.waitForSupertransactionReceipt({
    hash: supertxHash,
  });

  if (!receipt.receipts || receipt.receipts.length === 0) {
    throw new Error('Upgrade may have failed - no receipts returned');
  }

  if (receipt.transactionStatus !== 'MINED_SUCCESS') {
    throw new Error(`Transaction failed with status: ${receipt.transactionStatus}`);
  }

  console.log('✅ Upgrade executed successfully\n');

  /* ----------------------------- verify upgraded Nexus info ----------------------------- */
  console.log('⏳ Verifying upgraded Nexus information...');

  const upgradedNexusInfo = await checkNexusInfo(publicClient, nexusAddress, NEW_MEE_VERSION);

  if (upgradedNexusInfo.version !== NEW_MEE_VERSION) {
    throw new Error(`Upgrade failed - expected v2.1.0, got: ${upgradedNexusInfo.version}`);
  }

  if (upgradedNexusInfo.isUpgradeNeeded) {
    throw new Error('Upgrade failed - account still needs upgrade');
  }

  console.log('✅ Nexus upgraded successfully\n');

  console.log('📋 Upgraded Nexus Information:');
  console.log(`   Address: ${upgradedNexusInfo.address}`);
  console.log(`   Deployed: ${upgradedNexusInfo.isDeployed}`);
  console.log(`   Implementation: ${upgradedNexusInfo.implAddr || 'N/A'}`);
  console.log(`   Version: ${upgradedNexusInfo.version || 'Unknown'}`);
  console.log(`   Account ID: ${upgradedNexusInfo.accountId || 'N/A'}`);
  console.log(`   Upgrade Needed: ${upgradedNexusInfo.isUpgradeNeeded}`);

  console.log('\n✅ Nexus account upgraded to v2.1.0!');
}

const executeAfterUpgrade = async (nexusAddressOverride: Hex) => {
  const { publicClient, meeClient, mcNexus, nexusAddress, ownerAddress } = await setupContext({
    chainId,
    currentVersion: NEW_MEE_VERSION,
    nexusAddressOverride,
  });

  const nexusInfo = await checkNexusInfo(publicClient, nexusAddress, NEW_MEE_VERSION);

  if (nexusInfo.version !== NEW_MEE_VERSION) {
    throw new Error(`Nexus account is not v2.1.0, found: ${nexusInfo.version}`);
  }

  const amount = 1n;
  const instructions = await mcNexus.buildComposable({
    type: 'transfer',
    data: {
      tokenAddress: USDC_BASE,
      chainId,
      amount,
      recipient: ownerAddress,
    },
  });


  const quote = await meeClient.getFusionQuote({
    instructions,
    trigger: {
      tokenAddress: USDC_BASE,
      chainId,
      amount,
    },
    feeToken: {
      address: USDC_BASE,
      chainId,
    },
  });

  const { hash: supertxHash } = await meeClient.executeFusionQuote({
    fusionQuote: quote,
  });

  console.log(`✅ Supertx sent: ${supertxHash}`);
  console.log(`   MEE scan: https://meescan.biconomy.io/details/${supertxHash}`);
  console.log(`   waiting for receipt...`);

  const receipt = await meeClient.waitForSupertransactionReceipt({
    hash: supertxHash,
  });

  console.log(`   receipt received!`);
  if (receipt.transactionStatus !== 'MINED_SUCCESS') {
    throw new Error(`Transaction failed with status: ${receipt.transactionStatus}`);
  }
  console.log('✅ Transaction executed successfully with upgraded Nexus account!');
};

async function main() {
  await upgrade();

  // try to execute a dummy tx after upgrade
  // const nexusAddressOverride = '<old nexus address>' as Hex;    // override using old nexus address
  // await executeAfterUpgrade(nexusAddressOverride);
}

void main();
