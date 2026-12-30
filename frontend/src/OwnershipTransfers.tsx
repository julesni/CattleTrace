import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldCheck,
  XCircle,
  Send,
  AlertCircle,
} from "lucide-react";
import type { Address } from "viem";

import type {
  AnimalRecord,
  OwnershipTransferRecord,
  UserRole,
} from "./lib/cattletrace";

import {
  getOwnershipTransfers,
  initiateAnimalOwnershipTransfer,
  acceptAnimalOwnershipTransfer,
  approveAnimalOwnershipTransfer,
  rejectAnimalOwnershipTransfer,
  isContractConfigured,
} from "./lib/cattletrace";

interface Props {
  animals: AnimalRecord[];
  walletAddress: Address | "";
  role: UserRole | "Unknown";
  connected: boolean;
  onRefreshAnimals: () => Promise<void>;
}

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function formatTimestamp(timestamp: bigint) {
  if (timestamp === 0n) return "Not recorded";

  return new Date(Number(timestamp) * 1000).toLocaleString();
}

function getStatus(status: number) {
  if (status === 1) return "Approved";
  if (status === 2) return "Rejected";
  return "Pending";
}

export default function OwnershipTransfers({
  animals,
  walletAddress,
  role,
  connected,
  onRefreshAnimals,
}: Props) {
  const [transfers, setTransfers] = useState<OwnershipTransferRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [selectedAnimal, setSelectedAnimal] = useState("");
  const [buyerAddress, setBuyerAddress] = useState("");

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const isOfficer =
    role === "Officer" || role === "Administrator";

  const currentAddress = walletAddress.toLowerCase();

  const loadTransfers = useCallback(async () => {
    if (!connected || !isContractConfigured()) {
      setTransfers([]);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const records = await getOwnershipTransfers();

      setTransfers(
        [...records].sort((a, b) =>
          a.id > b.id ? -1 : a.id < b.id ? 1 : 0,
        ),
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to retrieve ownership transfers.",
      );
    } finally {
      setLoading(false);
    }
  }, [connected]);

  useEffect(() => {
  const timer = window.setTimeout(() => {
    void loadTransfers();
  }, 0);

  return () => window.clearTimeout(timer);
}, [loadTransfers]);

  const visibleTransfers = transfers.filter((transfer) => {
    if (isOfficer) return true;

    return (
      transfer.previousOwner.toLowerCase() === currentAddress ||
      transfer.proposedNewOwner.toLowerCase() === currentAddress
    );
  });

  const ownedAnimals = animals.filter(
    (animal) =>
      animal.status === 0 &&
      animal.currentOwner.toLowerCase() === currentAddress,
  );

  const pendingCount = visibleTransfers.filter(
    (transfer) => transfer.status === 0,
  ).length;

  const approvedCount = visibleTransfers.filter(
    (transfer) => transfer.status === 1,
  ).length;

  async function refreshAll() {
    await loadTransfers();
    await onRefreshAnimals();
  }

  async function submitTransfer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!selectedAnimal || !buyerAddress.trim()) {
      setError("Select an animal and enter the buyer's wallet address.");
      return;
    }

    try {
      setSubmitting(true);

      const hash = await initiateAnimalOwnershipTransfer({
        animalId: BigInt(selectedAnimal),
        buyerAddress: buyerAddress.trim(),
      });

      setSuccess(
        `Ownership transfer initiated successfully. Transaction: ${shortAddress(hash)}`,
      );

      setSelectedAnimal("");
      setBuyerAddress("");

      await loadTransfers();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to initiate ownership transfer.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function acceptTransfer(transferId: bigint) {
    setError("");
    setSuccess("");

    try {
      setSubmitting(true);

      const hash =
        await acceptAnimalOwnershipTransfer(transferId);

      setSuccess(
        `Transfer acceptance confirmed. Transaction: ${shortAddress(hash)}`,
      );

      await loadTransfers();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to accept ownership transfer.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function reviewTransfer(
    transferId: bigint,
    action: "approve" | "reject",
  ) {
    setError("");
    setSuccess("");

    try {
      setSubmitting(true);

      const hash =
        action === "approve"
          ? await approveAnimalOwnershipTransfer(transferId)
          : await rejectAnimalOwnershipTransfer(transferId);

      setSuccess(
        `Ownership transfer ${action === "approve" ? "approved" : "rejected"}. Transaction: ${shortAddress(hash)}`,
      );

      await refreshAll();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to review ownership transfer.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">LIVESTOCK MANAGEMENT</div>
          <h1>Ownership Transfers</h1>
          <p>
            Manage ownership changes with owner consent, buyer acceptance
            and officer verification.
          </p>
        </div>

        <button
          className="filter-button"
          onClick={() => void refreshAll()}
          disabled={!connected || loading || submitting}
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>

      {!connected && (
        <div className="notice">
          <AlertCircle size={18} />
          <div>
            <strong>Wallet connection required</strong>
            <span>
              Connect MetaMask to access ownership-transfer records.
            </span>
          </div>
        </div>
      )}

      {connected && role === "Public User" && (
        <div className="notice">
          <ShieldCheck size={18} />
          <div>
            <strong>Owner registration required</strong>
            <span>
              Register as a livestock owner before accepting an ownership
              transfer. Use the registration option in the connected
              blockchain identity section.
            </span>
          </div>
        </div>
      )}

      <section className="stats-grid">
        <div className="stat-card">
          <div className="stat-top">
            <span>Visible Transfers</span>
            <div className="stat-icon">
              <ArrowLeftRight size={20} />
            </div>
          </div>
          <div className="stat-value">{transfers.length === 0 && !isOfficer ? visibleTransfers.length : visibleTransfers.length}</div>
          <div className="stat-change">Retrieved from blockchain</div>
        </div>

        <div className="stat-card">
          <div className="stat-top">
            <span>Pending</span>
            <div className="stat-icon">
              <Clock size={20} />
            </div>
          </div>
          <div className="stat-value">{pendingCount}</div>
          <div className="stat-change">Awaiting review or acceptance</div>
        </div>

        <div className="stat-card">
          <div className="stat-top">
            <span>Approved</span>
            <div className="stat-icon">
              <CheckCircle2 size={20} />
            </div>
          </div>
          <div className="stat-value">{approvedCount}</div>
          <div className="stat-change">Completed transfers</div>
        </div>
      </section>

      {error && (
        <div className="wallet-alert">
          <AlertCircle size={17} />
          <span>{error}</span>
          <button onClick={() => setError("")}>×</button>
        </div>
      )}

      {success && (
        <div className="notice">
          <CheckCircle2 size={18} />
          <div>
            <strong>Transaction successful</strong>
            <span>{success}</span>
          </div>
        </div>
      )}

      {connected && !isOfficer && ownedAnimals.length > 0 && (
        <section className="panel" style={{ marginBottom: 20 }}>
          <div className="panel-heading">
            <div>
              <h3>Initiate ownership transfer</h3>
              <p>
                Select an animal and provide the proposed buyer's wallet
                address.
              </p>
            </div>
            <Send size={22} />
          </div>

          <form
            onSubmit={submitTransfer}
            style={{
              padding: "12px 0 8px",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 16,
            }}
          >
            <label
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 7,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              Animal
              <select
                value={selectedAnimal}
                onChange={(event) =>
                  setSelectedAnimal(event.target.value)
                }
                required
              >
                <option value="">Select an animal</option>
                {ownedAnimals.map((animal) => (
                  <option
                    key={animal.id.toString()}
                    value={animal.id.toString()}
                  >
                    CT-{animal.id.toString().padStart(4, "0")} — {animal.tagId}
                  </option>
                ))}
              </select>
            </label>

            <label
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 7,
                fontSize: 13,
                fontWeight: 600,
              }}
            >
              Buyer's wallet address
              <input
                value={buyerAddress}
                onChange={(event) =>
                  setBuyerAddress(event.target.value)
                }
                placeholder="0x..."
                required
              />
            </label>

            <div
              style={{
                gridColumn: "1 / -1",
                display: "flex",
                justifyContent: "flex-end",
              }}
            >
              <button
                type="submit"
                className="primary-button"
                disabled={submitting || !isContractConfigured()}
              >
                <Send size={16} />
                {submitting ? "Processing..." : "Initiate transfer"}
              </button>
            </div>
          </form>

          <p style={{ fontSize: 12, color: "#667085" }}>
            The buyer must register as a livestock owner and accept the
            transfer. An authorized officer must then approve it before
            ownership changes.
          </p>
        </section>
      )}

      {connected && !isOfficer && ownedAnimals.length === 0 && (
        <div className="notice">
          <AlertCircle size={18} />
          <div>
            <strong>No eligible animals</strong>
            <span>
              You do not currently own any active animals in the registry.
            </span>
          </div>
        </div>
      )}

      <section className="panel">
        <div className="panel-heading">
          <div>
            <h3>
              {isOfficer ? "Transfer review queue" : "Your ownership transfers"}
            </h3>
            <p>
              {isOfficer
                ? "Review buyer acceptance and authorize ownership changes."
                : "Transfers involving your connected wallet."}
            </p>
          </div>
          <ShieldCheck size={22} />
        </div>

        {loading ? (
          <div style={{ padding: 25, textAlign: "center" }}>
            <RefreshCw size={18} /> Loading ownership transfers...
          </div>
        ) : visibleTransfers.length === 0 ? (
          <div style={{ padding: 30, textAlign: "center", color: "#667085" }}>
            No ownership transfers found.
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>TRANSFER / ANIMAL</th>
                  <th>PREVIOUS OWNER</th>
                  <th>PROPOSED BUYER</th>
                  <th>BUYER ACCEPTANCE</th>
                  <th>STATUS</th>
                  <th>INITIATED</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>

              <tbody>
                {visibleTransfers.map((transfer) => {
                  const isBuyer =
                    transfer.proposedNewOwner.toLowerCase() === currentAddress;

                  const isPending = transfer.status === 0;

                  return (
                    <tr key={transfer.id.toString()}>
                      <td>
                        <strong>TR-{transfer.id.toString().padStart(4, "0")}</strong>
                        <span style={{ display: "block", fontSize: 12 }}>
                          CT-{transfer.animalId.toString().padStart(4, "0")}
                        </span>
                      </td>

                      <td className="wallet-address">
                        {shortAddress(transfer.previousOwner)}
                      </td>

                      <td className="wallet-address">
                        {shortAddress(transfer.proposedNewOwner)}
                      </td>

                      <td>
                        <span
                          className={`status-badge ${
                            transfer.buyerAccepted
                              ? "status-active"
                              : "status-pending"
                          }`}
                        >
                          {transfer.buyerAccepted ? "Accepted" : "Awaiting"}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`status-badge ${
                            transfer.status === 1
                              ? "status-active"
                              : transfer.status === 2
                                ? "status-inactive"
                                : "status-pending"
                          }`}
                        >
                          {getStatus(transfer.status)}
                        </span>
                      </td>

                      <td>{formatTimestamp(transfer.initiatedAt)}</td>

                      <td>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {isBuyer &&
                            isPending &&
                            !transfer.buyerAccepted && (
                              <button
                                className="primary-button"
                                disabled={submitting}
                                onClick={() =>
                                  void acceptTransfer(transfer.id)
                                }
                              >
                                Accept
                              </button>
                            )}

                          {isOfficer && isPending && (
                            <>
                              <button
                                className="primary-button"
                                disabled={submitting || !transfer.buyerAccepted}
                                title={
                                  transfer.buyerAccepted
                                    ? "Approve ownership transfer"
                                    : "Buyer must accept first"
                                }
                                onClick={() =>
                                  void reviewTransfer(transfer.id, "approve")
                                }
                              >
                                Approve
                              </button>

                              <button
                                className="filter-button"
                                disabled={submitting}
                                onClick={() =>
                                  void reviewTransfer(transfer.id, "reject")
                                }
                              >
                                <XCircle size={14} />
                                Reject
                              </button>
                            </>
                          )}

                          {isOfficer &&
                            isPending &&
                            !transfer.buyerAccepted && (
                              <span style={{ fontSize: 11, color: "#667085" }}>
                                Awaiting buyer
                              </span>
                            )}

                          {!isOfficer &&
                            !isBuyer &&
                            isPending && (
                              <span style={{ fontSize: 11, color: "#667085" }}>
                                Awaiting buyer/officer
                              </span>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}