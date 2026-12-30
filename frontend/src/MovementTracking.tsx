import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MapPin,
  RefreshCw,
  Send,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import type { Address } from "viem";

import type {
  AnimalRecord,
  MovementInput,
  MovementRecord,
  MovementReason,
  UserRole,
} from "./lib/cattletrace";

import {
  approveAnimalMovement,
  getMovementRequests,
  rejectAnimalMovement,
  requestAnimalMovement,
  isContractConfigured,
} from "./lib/cattletrace";

interface Props {
  animals: AnimalRecord[];
  walletAddress: Address | "";
  role: UserRole | "Unknown";
  connected: boolean;
  onRefreshAnimals: () => Promise<void>;
}

const reasons: { value: MovementReason; label: string }[] = [
  { value: 0, label: "Grazing" },
  { value: 1, label: "Veterinary treatment" },
  { value: 2, label: "Breeding" },
  { value: 3, label: "Farm relocation" },
  { value: 4, label: "Sale" },
  { value: 5, label: "Other" },
];

function statusLabel(status: number) {
  if (status === 1) return "Approved";
  if (status === 2) return "Rejected";
  return "Pending";
}

function statusClass(status: number) {
  if (status === 1) return "status-active";
  if (status === 2) return "status-inactive";
  return "status-pending";
}

function dateLabel(timestamp: bigint) {
  if (timestamp === 0n) return "Not recorded";

  return new Date(Number(timestamp) * 1000).toLocaleString();
}

function shortAddress(address: string) {
  if (!address || /^0x0{40}$/i.test(address)) return "—";
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

export default function MovementTracking({
  animals,
  walletAddress,
  role,
  connected,
  onRefreshAnimals,
}: Props) {
  const [movements, setMovements] = useState<MovementRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reviewingId, setReviewingId] = useState<bigint | null>(null);

  const [animalId, setAnimalId] = useState("");
  const [destination, setDestination] = useState("");
  const [reason, setReason] = useState<MovementReason>(0);
  const [ownershipTransferRequired, setOwnershipTransferRequired] =
    useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const isOfficer = role === "Officer" || role === "Administrator";

  // Only animals owned by the connected wallet can be moved by that wallet.
  const ownedAnimals = animals.filter(
    (animal) =>
      walletAddress &&
      animal.currentOwner.toLowerCase() === walletAddress.toLowerCase() &&
      animal.status === 0,
  );

  const selectedAnimal = ownedAnimals.find(
    (animal) => animal.id.toString() === animalId,
  );

  const loadMovements = useCallback(async () => {
    if (!connected || !isContractConfigured()) {
      setMovements([]);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const records = await getMovementRequests();

      // Newest requests first.
      setMovements([...records].reverse());
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to retrieve movement records.",
      );
    } finally {
      setLoading(false);
    }
  }, [connected]);

 useEffect(() => {
  const timer = window.setTimeout(() => {
    void loadMovements();
  }, 0);

  return () => window.clearTimeout(timer);
}, [loadMovements]);

  async function submitMovement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!connected || !walletAddress) {
      setError("Connect your MetaMask wallet first.");
      return;
    }

    if (!selectedAnimal) {
      setError("Select an active animal owned by your connected wallet.");
      return;
    }

    if (!destination.trim()) {
      setError("Enter the destination.");
      return;
    }

    if (
      destination.trim().toLowerCase() ===
      selectedAnimal.recordedLocation.trim().toLowerCase()
    ) {
      setError("The destination must differ from the current location.");
      return;
    }

    const input: MovementInput = {
      animalId: selectedAnimal.id,
      destination: destination.trim(),
      reason,
      ownershipTransferRequired,
    };

    setSubmitting(true);

    try {
      const hash = await requestAnimalMovement(input);

      setSuccess(
        `Movement request confirmed. Transaction: ${shortAddress(hash)}`,
      );

      setAnimalId("");
      setDestination("");
      setReason(0);
      setOwnershipTransferRequired(false);

      await loadMovements();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to submit the movement request.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function reviewMovement(
    movementId: bigint,
    action: "approve" | "reject",
  ) {
    setError("");
    setSuccess("");
    setReviewingId(movementId);

    try {
      const hash =
        action === "approve"
          ? await approveAnimalMovement(movementId)
          : await rejectAnimalMovement(movementId);

      setSuccess(
        `Movement ${action === "approve" ? "approved" : "rejected"}. Transaction: ${shortAddress(hash)}`,
      );

      await Promise.all([loadMovements(), onRefreshAnimals()]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Unable to ${action} movement.`,
      );
    } finally {
      setReviewingId(null);
    }
  }

  const pendingCount = movements.filter(
    (movement) => movement.status === 0,
  ).length;

  const approvedCount = movements.filter(
    (movement) => movement.status === 1,
  ).length;

  const rejectedCount = movements.filter(
    (movement) => movement.status === 2,
  ).length;

  const visibleMovements = isOfficer
    ? movements
    : movements.filter(
        (movement) =>
          walletAddress &&
          movement.requestedBy.toLowerCase() ===
            walletAddress.toLowerCase(),
      );

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">LIVESTOCK MANAGEMENT</div>
          <h1>Movement Tracking</h1>
          <p>
            Submit livestock movement requests and monitor officer decisions.
          </p>
        </div>

        <button
          className="filter-button"
          onClick={() => void loadMovements()}
          disabled={!connected || loading}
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
            <span>Connect MetaMask to access movement records.</span>
          </div>
        </div>
      )}

      {connected && !isContractConfigured() && (
        <div className="notice">
          <Clock size={18} />
          <div>
            <strong>Awaiting contract deployment</strong>
            <span>
              Movement tracking will become available after configuring the
              deployed CattleTrace contract address.
            </span>
          </div>
        </div>
      )}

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
            <strong>Transaction confirmed</strong>
            <span>{success}</span>
          </div>
        </div>
      )}

      <section className="stats-grid">
        <MovementStat
          title="Total Requests"
          value={movements.length}
          icon={<MapPin size={20} />}
        />

        <MovementStat
          title="Pending"
          value={pendingCount}
          icon={<Clock size={20} />}
        />

        <MovementStat
          title="Approved"
          value={approvedCount}
          icon={<CheckCircle2 size={20} />}
        />

        <MovementStat
          title="Rejected"
          value={rejectedCount}
          icon={<XCircle size={20} />}
        />
      </section>

      {connected && isContractConfigured() && (
        <section className="panel" style={{ marginBottom: 20 }}>
          <div className="panel-heading">
            <div>
              <h3>Submit a movement request</h3>
              <p>
                Only the current owner of an active animal can request its
                movement.
              </p>
            </div>

            <Send size={21} />
          </div>

          {ownedAnimals.length === 0 ? (
            <div style={{ padding: "15px 0", color: "#66736b" }}>
              No active animals are registered to your connected wallet.
            </div>
          ) : (
            <form
              onSubmit={submitMovement}
              style={{
                padding: "12px 0 8px",
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 16,
              }}
            >
              <MovementField label="Select animal">
                <select
                  value={animalId}
                  onChange={(event) => setAnimalId(event.target.value)}
                  required
                >
                  <option value="">Choose an animal</option>

                  {ownedAnimals.map((animal) => (
                    <option key={animal.id.toString()} value={animal.id.toString()}>
                      CT-{animal.id.toString().padStart(4, "0")} — {animal.tagId}
                    </option>
                  ))}
                </select>
              </MovementField>

              <MovementField label="Destination">
                <input
                  value={destination}
                  onChange={(event) => setDestination(event.target.value)}
                  placeholder="e.g. Rwamagana, Eastern Province"
                  required
                />
              </MovementField>

              <MovementField label="Movement reason">
                <select
                  value={reason}
                  onChange={(event) =>
                    setReason(Number(event.target.value) as MovementReason)
                  }
                >
                  {reasons.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </MovementField>

              {selectedAnimal && (
                <div
                  style={{
                    gridColumn: "1 / -1",
                    background: "#f6f8f6",
                    borderRadius: 9,
                    padding: 13,
                    fontSize: 13,
                  }}
                >
                  <strong>Current recorded location:</strong>{" "}
                  {selectedAnimal.recordedLocation}
                </div>
              )}

              <label
                style={{
                  gridColumn: "1 / -1",
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 10,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={ownershipTransferRequired}
                  onChange={(event) =>
                    setOwnershipTransferRequired(event.target.checked)
                  }
                />

                <span>
                  <strong>Ownership transfer required</strong>
                  <br />
                  <span style={{ color: "#66736b" }}>
                    Tick this if the movement is associated with a proposed
                    ownership change. Ownership must still be transferred
                    through the separate ownership-transfer process.
                  </span>
                </span>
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
                  disabled={submitting || !animalId}
                >
                  {submitting ? (
                    <>
                      <RefreshCw size={16} />
                      Waiting for confirmation...
                    </>
                  ) : (
                    <>
                      <Send size={16} />
                      Submit movement request
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      <section className="panel registry-panel">
        <div className="panel-heading" style={{ padding: "20px 20px 12px" }}>
          <div>
            <h3>{isOfficer ? "Movement requests for review" : "Your movement requests"}</h3>
            <p>
              {isOfficer
                ? "Review requests submitted by livestock owners."
                : "Track the status of movement requests submitted by your wallet."}
            </p>
          </div>

          <ShieldCheck size={21} />
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>REQUEST</th>
                <th>ANIMAL</th>
                <th>FROM</th>
                <th>DESTINATION</th>
                <th>REASON</th>
                <th>OWNER WALLET</th>
                <th>REQUESTED</th>
                <th>STATUS</th>
                {isOfficer && <th>ACTION</th>}
              </tr>
            </thead>

            <tbody>
              {visibleMovements.map((movement) => {
                const reasonLabel =
                  reasons.find((item) => item.value === movement.reason)
                    ?.label ?? "Other";

                return (
                  <tr key={movement.id.toString()}>
                    <td>MV-{movement.id.toString().padStart(4, "0")}</td>

                    <td>
                      CT-{movement.animalId.toString().padStart(4, "0")}
                    </td>

                    <td>{movement.fromLocation}</td>
                    <td>{movement.toLocation}</td>
                    <td>{reasonLabel}</td>
                    <td className="wallet-address">
                      {shortAddress(movement.requestedBy)}
                    </td>
                    <td>{dateLabel(movement.requestedAt)}</td>

                    <td>
                      <span
                        className={`status-badge ${statusClass(movement.status)}`}
                      >
                        {statusLabel(movement.status)}
                      </span>

                      {movement.ownershipTransferRequired && (
                        <div
                          style={{
                            fontSize: 11,
                            color: "#8b5e16",
                            marginTop: 5,
                          }}
                        >
                          Transfer required
                        </div>
                      )}
                    </td>

                    {isOfficer && (
                      <td>
                        {movement.status === 0 ? (
                          <div
                            style={{
                              display: "flex",
                              gap: 6,
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              className="primary-button"
                              style={{ padding: "7px 9px", fontSize: 12 }}
                              disabled={reviewingId !== null}
                              onClick={() =>
                                void reviewMovement(movement.id, "approve")
                              }
                            >
                              {reviewingId === movement.id ? (
                                <RefreshCw size={13} />
                              ) : (
                                <CheckCircle2 size={13} />
                              )}
                              Approve
                            </button>

                            <button
                              className="filter-button"
                              style={{ padding: "7px 9px", fontSize: 12 }}
                              disabled={reviewingId !== null}
                              onClick={() =>
                                void reviewMovement(movement.id, "reject")
                              }
                            >
                              <XCircle size={13} />
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span style={{ color: "#66736b", fontSize: 12 }}>
                            {movement.reviewedBy
                              ? shortAddress(movement.reviewedBy)
                              : "Reviewed"}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}

              {!loading && visibleMovements.length === 0 && (
                <tr>
                  <td colSpan={isOfficer ? 9 : 8}>
                    No movement requests are available.
                  </td>
                </tr>
              )}

              {loading && (
                <tr>
                  <td colSpan={isOfficer ? 9 : 8}>
                    Loading movement records from Sepolia...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <span>{visibleMovements.length} movement requests</span>
          <span>Source: CattleTrace smart contract</span>
        </div>
      </section>
    </>
  );
}

function MovementField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 7,
        fontSize: 13,
        fontWeight: 600,
      }}
    >
      {label}
      {children}
    </label>
  );
}

function MovementStat({
  title,
  value,
  icon,
}: {
  title: string;
  value: number;
  icon: React.ReactNode;
}) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{title}</span>
        <div className="stat-icon">{icon}</div>
      </div>

      <div className="stat-value">{value}</div>

      <div className="stat-change">
        <MapPin size={14} />
        Blockchain records
      </div>
    </div>
  );
}