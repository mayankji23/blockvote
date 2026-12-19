import { ethers } from "hardhat";
import * as fs from "fs";
import * as path from "path";

async function main() {
  console.log("🗳️  Deploying BlockVote...");

  const BlockVote = await ethers.getContractFactory("BlockVote");
  const blockVote = await BlockVote.deploy();
  await blockVote.waitForDeployment();

  const address = await blockVote.getAddress();
  console.log(`✅ BlockVote deployed to: ${address}`);

  // Write deployed address to frontend/lib/deployed-address.json
  const frontendLibDir = path.join(__dirname, "..", "frontend", "lib");
  if (!fs.existsSync(frontendLibDir)) {
    fs.mkdirSync(frontendLibDir, { recursive: true });
  }

  const addressPath = path.join(frontendLibDir, "deployed-address.json");
  fs.writeFileSync(
    addressPath,
    JSON.stringify({ address }, null, 2)
  );
  console.log(`📄 Address written to: ${addressPath}`);

  // Copy ABI to frontend/lib/BlockVote.json
  const artifactPath = path.join(
    __dirname,
    "..",
    "artifacts",
    "contracts",
    "BlockVote.sol",
    "BlockVote.json"
  );
  const abiDestPath = path.join(frontendLibDir, "BlockVote.json");

  if (fs.existsSync(artifactPath)) {
    const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf-8"));
    fs.writeFileSync(
      abiDestPath,
      JSON.stringify({ abi: artifact.abi }, null, 2)
    );
    console.log(`📄 ABI written to: ${abiDestPath}`);
  } else {
    console.error("❌ Artifact not found. Run 'npx hardhat compile' first.");
    process.exit(1);
  }

  console.log("\n🎉 Deployment complete! Frontend files are ready.");
  console.log("   Start the frontend with: cd frontend && npm run dev");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
