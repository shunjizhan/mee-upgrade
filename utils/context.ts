import {
  createMeeClient,
  getChain,
  getMEEVersion,
  MEEVersion,
  toMultichainNexusAccount,
  type MeeClient,
  type MultichainSmartAccount,
} from '@biconomy/abstractjs';
import { createPublicClient, http, type Address, type PublicClient } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

export interface Context {
  ownerAddress: `0x${string}`;
  publicClient: PublicClient;
  meeClient: MeeClient;
  mcNexus: MultichainSmartAccount;
  nexusAddress: `0x${string}`;
}

export interface ContextConfig {
  chainId: number;
  currentVersion: MEEVersion;
  nexusAddressOverride?: `0x${string}`;   // override using old nexus address
}

/**
 * Setup context for upgrade
 * Creates MEE client, multichain Nexus account, and public client
 */
export async function setupContext(config: ContextConfig): Promise<Context> {
  const { chainId, currentVersion, nexusAddressOverride } = config;

  // Read KEY from environment
  const privateKey = process.env.KEY;
  if (!privateKey) {
    throw new Error('Missing KEY in .env file');
  }

  const testAccount = privateKeyToAccount(privateKey as `0x${string}`);
  const ownerAddress = testAccount.address;

  const chain = getChain(chainId);

  // Initialize mcNexus with current version config
  const mcNexus: MultichainSmartAccount = await toMultichainNexusAccount({
    signer: testAccount,
    chainConfigurations: [{
      chain,
      transport: http(),
      version: getMEEVersion(currentVersion),
      ...(nexusAddressOverride ? { accountAddress: nexusAddressOverride } : {}),
    }],
  });

  // Create MEE client
  const meeClient: MeeClient = await createMeeClient({
    account: mcNexus,
  });

  const nexusAddress = mcNexus.addressOn(chainId)!;

  // Create public client
  const publicClient: PublicClient = createPublicClient({
    chain,
    transport: http(),
  });

  console.log(`Owner (EOA): ${ownerAddress}`);
  console.log(`Nexus Address: ${nexusAddress}`);

  return {
    ownerAddress,
    publicClient,
    meeClient,
    mcNexus,
    nexusAddress,
  };
}
