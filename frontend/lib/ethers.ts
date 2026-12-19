import { ethers } from "ethers";

// Default localhost chain details
export const LOCALHOST_CHAIN_ID_HEX = "0x7a69"; // 31337 in hex
export const LOCALHOST_CHAIN_ID_DEC = 31337;

export interface DeployedConfig {
  address: string;
}

export interface ContractArtifact {
  abi: any[];
}

export function getContractMetadata(): { address: string; abi: any[] } {
  let address = "";
  let abi: any[] = [];

  try {
    const deployedAddress = require("@/lib/deployed-address.json");
    address = deployedAddress.address;
  } catch (err) {
    console.error("deployed-address.json is missing or invalid", err);
  }

  try {
    const artifact = require("@/lib/BlockVote.json");
    abi = artifact.abi;
  } catch (err) {
    console.error("BlockVote.json ABI is missing or invalid", err);
  }

  return { address, abi };
}

export function getProvider(): ethers.BrowserProvider {
  if (typeof window === "undefined" || !(window as any).ethereum) {
    throw new Error("MetaMask is not installed. Please install MetaMask to use BlockVote.");
  }
  return new ethers.BrowserProvider((window as any).ethereum);
}

export function getContract(signerOrProvider: ethers.Signer | ethers.Provider): ethers.Contract {
  const { address, abi } = getContractMetadata();
  if (!address) {
    throw new Error("Smart contract address not found. Run the deploy script first ('npm run deploy').");
  }
  if (!abi || abi.length === 0) {
    throw new Error("Smart contract ABI not found. Compile and deploy the contract first.");
  }
  return new ethers.Contract(address, abi, signerOrProvider);
}

export async function checkIsCorrectChain(): Promise<boolean> {
  if (typeof window === "undefined" || !(window as any).ethereum) return false;
  try {
    const chainIdHex = await (window as any).ethereum.request({ method: "eth_chainId" });
    return chainIdHex === LOCALHOST_CHAIN_ID_HEX || parseInt(chainIdHex, 16) === LOCALHOST_CHAIN_ID_DEC;
  } catch {
    return false;
  }
}

export async function switchOrAddLocalhostNetwork(): Promise<void> {
  if (typeof window === "undefined" || !(window as any).ethereum) {
    throw new Error("MetaMask is not installed.");
  }

  try {
    // Try switching to chain
    await (window as any).ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: LOCALHOST_CHAIN_ID_HEX }],
    });
  } catch (switchError: any) {
    // 4902 indicates chain has not been added to MetaMask
    if (switchError.code === 4902 || switchError?.data?.originalError?.code === 4902) {
      await (window as any).ethereum.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: LOCALHOST_CHAIN_ID_HEX,
            chainName: "Hardhat Localhost (31337)",
            rpcUrls: ["http://127.0.0.1:8545"],
            nativeCurrency: {
              name: "Ether",
              symbol: "ETH",
              decimals: 18,
            },
          },
        ],
      });
    } else {
      throw switchError;
    }
  }
}

export function parseContractError(err: any): string {
  if (!err) return "An unknown error occurred.";

  const message = err.message || err.toString();

  // User rejected
  if (
    err.code === "ACTION_REJECTED" ||
    err.code === 4001 ||
    message.includes("user rejected") ||
    message.includes("User rejected")
  ) {
    return "Transaction rejected in MetaMask.";
  }

  // Exact smart contract reverts
  if (message.includes("Already voted")) return "You have already voted in this election.";
  if (message.includes("Voter not registered")) return "Wallet not registered — contact the election admin.";
  if (message.includes("Election not open")) return "Election is not currently open for voting.";
  if (message.includes("Election is closed")) return "Election has been closed.";
  if (message.includes("Election already started")) return "Election has already been started.";
  if (message.includes("Not admin")) return "Access denied: Connected wallet is not the election admin.";
  if (message.includes("Invalid candidate")) return "Invalid candidate selected.";
  if (message.includes("Voter already registered")) return "This voter address is already registered.";
  if (message.includes("Add candidates first")) return "Cannot open election: Add at least one candidate first.";

  // Reason extraction if available
  if (err.reason) {
    return err.reason;
  }

  return message.slice(0, 160);
}
