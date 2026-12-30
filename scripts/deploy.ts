import { network } from "hardhat";

const SEPOLIA_CHAIN_ID = 11155111;

async function main() {
  const { viem, networkName } = await network.create();

  const publicClient = await viem.getPublicClient();
  const [deployer] = await viem.getWalletClients();

  if (!deployer) {
    throw new Error("No deployment wallet configured.");
  }

  const chainId = await publicClient.getChainId();

  if (chainId !== SEPOLIA_CHAIN_ID) {
    throw new Error(
      `Wrong network. Expected Sepolia (${SEPOLIA_CHAIN_ID}), received ${chainId}.`,
    );
  }

  const balance = await publicClient.getBalance({
    address: deployer.account.address,
  });

  console.log("\n================================");
  console.log("       CATTLETRACE DEPLOYMENT");
  console.log("================================");
  console.log("Network:", networkName);
  console.log("Chain ID:", chainId);
  console.log("Deployer:", deployer.account.address);
  console.log("Balance:", balance.toString(), "wei");
  console.log("\nDeploying CattleTrace...");

  const cattleTrace = await viem.deployContract("CattleTrace", [], {
    confirmations: 2,
  });

  console.log("\n================================");
  console.log("       DEPLOYMENT SUCCESSFUL");
  console.log("================================");
  console.log("Contract:", "CattleTrace");
  console.log("Address:", cattleTrace.address);
  console.log("Network: Sepolia");
  console.log(
    "Explorer:",
    `https://sepolia.etherscan.io/address/${cattleTrace.address}`,
  );
}

main().catch((error) => {
  console.error("\nDeployment failed:");
  console.error(error);
  process.exitCode = 1;
});