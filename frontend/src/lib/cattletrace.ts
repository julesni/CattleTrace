import {
  createPublicClient,
  createWalletClient,
  custom,
  getAddress,
  isAddress,
  parseAbiItem,
  type Abi,
  type Address,
  type Hex,
} from "viem";

import { sepolia } from "viem/chains";
import cattleTraceAbiJson from "../abi/CattleTrace.json";

const ABI = cattleTraceAbiJson as Abi;

export const SEPOLIA_CHAIN_ID = 11155111;

const configuredAddress = import.meta.env.VITE_CATTLETRACE_ADDRESS as
  | string
  | undefined;

const deploymentBlock = Number(
  import.meta.env.VITE_CATTLETRACE_DEPLOYMENT_BLOCK || "0",
);

export const CONTRACT_ADDRESS: Address | null =
  configuredAddress && isAddress(configuredAddress)
    ? getAddress(configuredAddress)
    : null;

export const publicClient = createPublicClient({
  chain: sepolia,
  transport: custom({
    request: async ({ method, params }) => {
      if (!window.ethereum) {
        throw new Error("MetaMask is not available.");
      }

      return window.ethereum.request({
        method,
        params,
      });
    },
  }),
});

export function getWalletClient() {
  if (!window.ethereum) {
    throw new Error("Please install MetaMask.");
  }

  return createWalletClient({
    chain: sepolia,
    transport: custom(window.ethereum),
  });
}

export type UserRole =
  | "Administrator"
  | "Officer"
  | "Owner"
  | "Public User";

export interface AnimalRecord {
  id: bigint;
  tagId: string;
  breed: string;
  sex: string;
  dateOfBirth: bigint;
  currentOwner: Address;
  recordedLocation: string;
  status: number;
  registeredAt: bigint;
}

const animalRegisteredEvent = parseAbiItem(
  "event AnimalRegistered(uint256 indexed animalId, string tagId, address indexed initialOwner, address indexed registeredBy)",
);

export function isContractConfigured(): boolean {
  return CONTRACT_ADDRESS !== null;
}

export async function getConnectedRole(
  account: Address,
): Promise<UserRole> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  const [adminRole, officerRole, ownerRole] = await Promise.all([
    publicClient.readContract({
      address: CONTRACT_ADDRESS,
      abi: ABI,
      functionName: "DEFAULT_ADMIN_ROLE",
    }),

    publicClient.readContract({
      address: CONTRACT_ADDRESS,
      abi: ABI,
      functionName: "OFFICER_ROLE",
    }),

    publicClient.readContract({
      address: CONTRACT_ADDRESS,
      abi: ABI,
      functionName: "OWNER_ROLE",
    }),
  ]);

  const [isAdmin, isOfficer, isOwner] = await Promise.all([
    publicClient.readContract({
      address: CONTRACT_ADDRESS,
      abi: ABI,
      functionName: "hasRole",
      args: [adminRole as Hex, account],
    }),

    publicClient.readContract({
      address: CONTRACT_ADDRESS,
      abi: ABI,
      functionName: "hasRole",
      args: [officerRole as Hex, account],
    }),

    publicClient.readContract({
      address: CONTRACT_ADDRESS,
      abi: ABI,
      functionName: "hasRole",
      args: [ownerRole as Hex, account],
    }),
  ]);

  if (isAdmin) return "Administrator";
  if (isOfficer) return "Officer";
  if (isOwner) return "Owner";

  return "Public User";
}

export async function getRegisteredAnimals(): Promise<AnimalRecord[]> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  if (
    !Number.isSafeInteger(deploymentBlock) ||
    deploymentBlock < 0
  ) {
    throw new Error("Invalid deployment block configuration.");
  }

  const logs = await publicClient.getLogs({
    address: CONTRACT_ADDRESS,
    event: animalRegisteredEvent,
    fromBlock: BigInt(deploymentBlock),
    toBlock: "latest",
  });

  const animalIds = [
    ...new Set(
      logs
        .map((log) => log.args.animalId)
        .filter((id): id is bigint => id !== undefined)
        .map((id) => id.toString()),
    ),
  ].map(BigInt);

  const records = await Promise.all(
    animalIds.map(async (animalId) => {
      return publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: ABI,
        functionName: "getAnimal",
        args: [animalId],
      });
    }),
  );

  return records as AnimalRecord[];
}

export async function registerAsOwner(): Promise<Hex> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  const walletClient = getWalletClient();
  const [account] = await walletClient.getAddresses();

  if (!account) {
    throw new Error("Connect your wallet first.");
  }

  const hash = await walletClient.writeContract({
    address: CONTRACT_ADDRESS,
    abi: ABI,
    functionName: "registerAsOwner",
    account,
  });

  await publicClient.waitForTransactionReceipt({ hash });

  return hash;
}
export interface RegisterAnimalInput {
  tagId: string;
  breed: string;
  sex: string;
  dateOfBirth: string;
  initialOwner: string;
  recordedLocation: string;
}

export async function registerAnimal(
  input: RegisterAnimalInput,
): Promise<Hex> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  // Validate required fields.
  if (
    !input.tagId.trim() ||
    !input.breed.trim() ||
    !input.sex.trim() ||
    !input.dateOfBirth ||
    !input.recordedLocation.trim()
  ) {
    throw new Error("Please complete all required fields.");
  }

  // Validate the owner's Ethereum address.
  if (!isAddress(input.initialOwner)) {
    throw new Error("Please enter a valid Ethereum wallet address.");
  }

  // Convert the date into a Unix timestamp.
  const birthDate = new Date(`${input.dateOfBirth}T00:00:00Z`);

  if (Number.isNaN(birthDate.getTime())) {
    throw new Error("Please enter a valid date of birth.");
  }

  if (birthDate.getTime() > Date.now()) {
    throw new Error("Date of birth cannot be in the future.");
  }

  const dateOfBirth = BigInt(
    Math.floor(birthDate.getTime() / 1000),
  );

  const walletClient = getWalletClient();
  const [account] = await walletClient.getAddresses();

  if (!account) {
    throw new Error("Connect your wallet first.");
  }

  const hash = await walletClient.writeContract({
    address: CONTRACT_ADDRESS,
    abi: ABI,
    functionName: "registerAnimal",
    args: [
      input.tagId.trim(),
      input.breed.trim(),
      input.sex.trim(),
      dateOfBirth,
      getAddress(input.initialOwner),
      input.recordedLocation.trim(),
    ],
    account,
  });

  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
  });

  if (receipt.status !== "success") {
    throw new Error("Animal registration transaction failed.");
  }

  return hash;
}
// --------------------------------------------------
// MOVEMENT TRACKING
// --------------------------------------------------

export type MovementReason =
  | 0 // Grazing
  | 1 // Veterinary treatment
  | 2 // Breeding
  | 3 // Farm relocation
  | 4 // Sale
  | 5; // Other

export interface MovementRecord {
  id: bigint;
  animalId: bigint;
  fromLocation: string;
  toLocation: string;
  reason: number;
  ownershipTransferRequired: boolean;
  requestedBy: Address;
  requestedAt: bigint;
  reviewedBy: Address;
  reviewedAt: bigint;
  status: number;
}

export interface MovementInput {
  animalId: bigint;
  destination: string;
  reason: MovementReason;
  ownershipTransferRequired: boolean;
}

const movementRequestedEvent = parseAbiItem(
  "event MovementRequested(uint256 indexed movementId, uint256 indexed animalId, address indexed requestedBy, string fromLocation, string toLocation, uint8 reason, bool ownershipTransferRequired)",
);

export async function getMovementRequests(): Promise<MovementRecord[]> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  const logs = await publicClient.getLogs({
    address: CONTRACT_ADDRESS,
    event: movementRequestedEvent,
    fromBlock: BigInt(deploymentBlock),
    toBlock: "latest",
  });

  const movementIds = [
    ...new Set(
      logs
        .map((log) => log.args.movementId)
        .filter((id): id is bigint => id !== undefined)
        .map((id) => id.toString()),
    ),
  ].map(BigInt);

  const movements = await Promise.all(
    movementIds.map(async (movementId) => {
      return publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: ABI,
        functionName: "getMovement",
        args: [movementId],
      });
    }),
  );

  return movements as MovementRecord[];
}

export async function getAnimalMovementHistory(
  animalId: bigint,
): Promise<MovementRecord[]> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  const movementIds = await publicClient.readContract({
    address: CONTRACT_ADDRESS,
    abi: ABI,
    functionName: "getMovementHistory",
    args: [animalId],
  });

  const movements = await Promise.all(
    (movementIds as bigint[]).map(async (movementId) => {
      return publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: ABI,
        functionName: "getMovement",
        args: [movementId],
      });
    }),
  );

  return movements as MovementRecord[];
}

export async function requestAnimalMovement(
  input: MovementInput,
): Promise<Hex> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  if (!input.destination.trim()) {
    throw new Error("Please enter the destination.");
  }

  const walletClient = getWalletClient();
  const [account] = await walletClient.getAddresses();

  if (!account) {
    throw new Error("Connect your wallet first.");
  }

  const hash = await walletClient.writeContract({
    address: CONTRACT_ADDRESS,
    abi: ABI,
    functionName: "requestMovement",
    args: [
      input.animalId,
      input.destination.trim(),
      input.reason,
      input.ownershipTransferRequired,
    ],
    account,
  });

  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
  });

  if (receipt.status !== "success") {
    throw new Error("Movement request transaction failed.");
  }

  return hash;
}

async function reviewMovement(
  movementId: bigint,
  action: "approveMovement" | "rejectMovement",
): Promise<Hex> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  const walletClient = getWalletClient();
  const [account] = await walletClient.getAddresses();

  if (!account) {
    throw new Error("Connect your wallet first.");
  }

  const hash = await walletClient.writeContract({
    address: CONTRACT_ADDRESS,
    abi: ABI,
    functionName: action,
    args: [movementId],
    account,
  });

  const receipt = await publicClient.waitForTransactionReceipt({
    hash,
  });

  if (receipt.status !== "success") {
    throw new Error("Movement review transaction failed.");
  }

  return hash;
}

export async function approveAnimalMovement(
  movementId: bigint,
): Promise<Hex> {
  return reviewMovement(movementId, "approveMovement");
}

export async function rejectAnimalMovement(
  movementId: bigint,
): Promise<Hex> {
  return reviewMovement(movementId, "rejectMovement");
}

// --------------------------------------------------
// OWNERSHIP TRANSFERS
// --------------------------------------------------

export interface OwnershipTransferRecord {
  id: bigint;
  animalId: bigint;
  previousOwner: Address;
  proposedNewOwner: Address;
  initiatedAt: bigint;
  buyerAccepted: boolean;
  acceptedAt: bigint;
  reviewedBy: Address;
  reviewedAt: bigint;
  status: number;
}

export interface OwnershipTransferInput {
  animalId: bigint;
  buyerAddress: string;
}

const ownershipTransferInitiatedEvent = parseAbiItem(
  "event OwnershipTransferInitiated(uint256 indexed transferId, uint256 indexed animalId, address indexed previousOwner, address proposedNewOwner)",
);

export async function getOwnershipTransfers(): Promise<OwnershipTransferRecord[]> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  const logs = await publicClient.getLogs({
    address: CONTRACT_ADDRESS,
    event: ownershipTransferInitiatedEvent,
    fromBlock: BigInt(deploymentBlock),
    toBlock: "latest",
  });

  const transferIds = [
    ...new Set(
      logs
        .map((log) => log.args.transferId)
        .filter((id): id is bigint => id !== undefined)
        .map((id) => id.toString()),
    ),
  ].map(BigInt);

  const transfers = await Promise.all(
    transferIds.map(async (transferId) => {
      return publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: ABI,
        functionName: "getOwnershipTransfer",
        args: [transferId],
      });
    }),
  );

  return transfers as OwnershipTransferRecord[];
}

export async function getAnimalOwnershipHistory(
  animalId: bigint,
): Promise<OwnershipTransferRecord[]> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  const transferIds = await publicClient.readContract({
    address: CONTRACT_ADDRESS,
    abi: ABI,
    functionName: "getOwnershipTransferHistory",
    args: [animalId],
  });

  const transfers = await Promise.all(
    (transferIds as bigint[]).map(async (transferId) => {
      return publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: ABI,
        functionName: "getOwnershipTransfer",
        args: [transferId],
      });
    }),
  );

  return transfers as OwnershipTransferRecord[];
}

export async function initiateAnimalOwnershipTransfer(
  input: OwnershipTransferInput,
): Promise<Hex> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  if (!isAddress(input.buyerAddress)) {
    throw new Error("Please enter a valid buyer wallet address.");
  }

  const buyerAddress = getAddress(input.buyerAddress);

  const walletClient = getWalletClient();
  const [account] = await walletClient.getAddresses();

  if (!account) {
    throw new Error("Connect your wallet first.");
  }

  if (account.toLowerCase() === buyerAddress.toLowerCase()) {
    throw new Error("You cannot transfer ownership to your own wallet.");
  }

  const hash = await walletClient.writeContract({
    address: CONTRACT_ADDRESS,
    abi: ABI,
    functionName: "initiateOwnershipTransfer",
    args: [input.animalId, buyerAddress],
    account,
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash });

  if (receipt.status !== "success") {
    throw new Error("Ownership transfer initiation failed.");
  }

  return hash;
}

export async function acceptAnimalOwnershipTransfer(
  transferId: bigint,
): Promise<Hex> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  const walletClient = getWalletClient();
  const [account] = await walletClient.getAddresses();

  if (!account) {
    throw new Error("Connect your wallet first.");
  }

  const hash = await walletClient.writeContract({
    address: CONTRACT_ADDRESS,
    abi: ABI,
    functionName: "acceptOwnershipTransfer",
    args: [transferId],
    account,
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash });

  if (receipt.status !== "success") {
    throw new Error("Ownership transfer acceptance failed.");
  }

  return hash;
}

async function reviewOwnershipTransfer(
  transferId: bigint,
  action: "approveOwnershipTransfer" | "rejectOwnershipTransfer",
): Promise<Hex> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("CattleTrace contract address is not configured.");
  }

  const walletClient = getWalletClient();
  const [account] = await walletClient.getAddresses();

  if (!account) {
    throw new Error("Connect your wallet first.");
  }

  const hash = await walletClient.writeContract({
    address: CONTRACT_ADDRESS,
    abi: ABI,
    functionName: action,
    args: [transferId],
    account,
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash });

  if (receipt.status !== "success") {
    throw new Error("Ownership transfer review failed.");
  }

  return hash;
}

export async function approveAnimalOwnershipTransfer(
  transferId: bigint,
): Promise<Hex> {
  return reviewOwnershipTransfer(
    transferId,
    "approveOwnershipTransfer",
  );
}

export async function rejectAnimalOwnershipTransfer(
  transferId: bigint,
): Promise<Hex> {
  return reviewOwnershipTransfer(
    transferId,
    "rejectOwnershipTransfer",
  );
}