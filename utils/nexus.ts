import { getMEEVersion, MEEVersion } from '@biconomy/abstractjs';
import type { Address, PublicClient } from 'viem';

/**
 * Minimal ABI for Nexus getImplementation() function
 */
export const GET_IMPLEMENTATION_ABI = [{
  name: 'getImplementation',
  type: 'function',
  stateMutability: 'view',
  inputs: [],
  outputs: [{ type: 'address', name: 'implementation' }],
}] as const;

/**
 * Information about a deployed Nexus account
 */
export interface NexusInfo {
  address: Address;
  isDeployed: boolean;
  implAddr?: Address;
  version?: MEEVersion;
  accountId?: string;
  isUpgradeNeeded?: boolean;
}

/**
 * Get all available information about a Nexus account from its address
 */
export async function checkNexusInfo(
  client: PublicClient,
  nexusAddr: Address,
  latestVersion: MEEVersion
): Promise<NexusInfo> {
  const code = await client.getCode({ address: nexusAddr });
  const isDeployed = code !== undefined && code !== '0x';

  const NON_DEPLOYED_INFO = {
    address: nexusAddr,
    isDeployed: false,
  };

  if (!isDeployed) {
    return NON_DEPLOYED_INFO;
  }

  let implAddr: Address;
  try {
    implAddr = await client.readContract({
      address: nexusAddr,
      abi: GET_IMPLEMENTATION_ABI,
      functionName: 'getImplementation',
    });
  } catch (err) {
    throw new Error(`Failed to get implementation address for Nexus account ${nexusAddr}`, { cause: err });
  }

  // Match impl address to known versions
  const versionInfo = getVersionInfo(implAddr);
  if (!versionInfo) {
    return NON_DEPLOYED_INFO;
  }

  const { version, accountId } = versionInfo;
  const isUpgradeNeeded = version !== latestVersion;

  return {
    address: nexusAddr,
    isDeployed: true,
    implAddr,
    version,
    accountId,
    isUpgradeNeeded,
  };
}

/**
 * Find MEE version by implementation address
 */
export function getVersionInfo(implAddr: Address): {
  version: MEEVersion;
  accountId: string;
} | null {
  const allVersions = [
    MEEVersion.V2_0_0,
    MEEVersion.V2_1_0,
    MEEVersion.V2_2_0,
  ];
  for (const version of allVersions) {
    const versionConfig = getMEEVersion(version);
    if (versionConfig.implementationAddress.toLowerCase() === implAddr.toLowerCase()) {
      return {
        version,
        accountId: versionConfig.accountId,
      };
    }
  }

  return null;
}
