import { NexusBootstrapAbi } from '@biconomy/abstractjs';
import {
  encodeAbiParameters,
  encodeFunctionData,
  parseAbi,
  type Address,
} from 'viem';

/**
 * Generate upgrade init data for Nexus account upgrade with validator initialization
 */
export function getUpgradeInitData(
  ownerAddress: Address,
  bootstrapAddress: Address,
): `0x${string}` {
  // Step 1: Encode initNexusWithDefaultValidator call with owner address
  const bootstrapCall = encodeFunctionData({
    abi: NexusBootstrapAbi,
    functionName: 'initNexusWithDefaultValidator',
    args: [ownerAddress],
  });

  // Step 2: Package bootstrap address + call as tuple
  const bootstrapData = encodeAbiParameters(
    [
      { name: 'bootstrap', type: 'address' },
      { name: 'initData', type: 'bytes' },
    ],
    [bootstrapAddress, bootstrapCall]
  );

  // Step 3: Wrap in initializeAccount call
  const upgradeInitData = encodeFunctionData({
    abi: parseAbi(['function initializeAccount(bytes initData)']),
    functionName: 'initializeAccount',
    args: [bootstrapData],
  });

  return upgradeInitData;
}
