const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying SunkenWardKub to KUB Testnet with account:", deployer.address);

  const feeData = await hre.ethers.provider.getFeeData();
  const gasPrice = feeData.gasPrice || hre.ethers.parseUnits("30", "gwei");
  console.log("Using Legacy gasPrice (gwei):", hre.ethers.formatUnits(gasPrice, "gwei"));

  const KUSDT_ADDRESS = "0x7d984C24d2499D840eB3b7016077164e15E5faA6";
  const Factory = await hre.ethers.getContractFactory("SunkenWardKub");
  const contract = await Factory.deploy(KUSDT_ADDRESS, { gasPrice, type: 0 });
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  console.log("\n==========================================");
  console.log("DEPLOYED TO KUB TESTNET SUCCESSFULLY!");
  console.log("Contract Address:", address);
  console.log("Testnet KUB Scan:", `https://testnet.kubscan.com/address/${address}`);
  console.log("==========================================\n");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
