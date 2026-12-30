import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  Beef,
  Clock,
  MapPin,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import type { Address } from "viem";
import {
  getRegisteredAnimals,
  getMovementRequests,
  getOwnershipTransfers,
  isContractConfigured,
} from "./lib/cattletrace";

import type {
  AnimalRecord,
  MovementRecord,
  OwnershipTransferRecord,
} from "./lib/cattletrace";

interface ActivityItem {
  id: string;
  animalId: bigint;
  tagId: string;
  title: string;
  description: string;
  actor: Address | null;
  timestamp: bigint;
  category: "registration" | "movement" | "ownership";
  status: "Completed" | "Pending" | "Approved" | "Rejected";
}

interface ActivityHistoryProps {
  walletAddress: Address | "";
  connected: boolean;
}

function formatDate(timestamp: bigint): string {
  if (timestamp === 0n) return "Not recorded";

  return new Date(Number(timestamp) * 1000).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function shortenAddress(address: Address | null): string {
  if (!address) return "Not available";

  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function statusClass(status: ActivityItem["status"]): string {
  switch (status) {
    case "Completed":
    case "Approved":
      return "status-approved";
    case "Rejected":
      return "status-rejected";
    default:
      return "status-pending";
  }
}

export default function ActivityHistory({
  walletAddress,
  connected,
}: ActivityHistoryProps) {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<
    "All" | "Registration" | "Movement" | "Ownership"
  >("All");

  const loadActivities = useCallback(async () => {
    if (!connected || !isContractConfigured()) {
      setActivities([]);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const [animals, movements, transfers] = await Promise.all([
        getRegisteredAnimals(),
        getMovementRequests(),
        getOwnershipTransfers(),
      ]);

      const animalMap = new Map<string, AnimalRecord>(
        animals.map((animal) => [animal.id.toString(), animal]),
      );

      const result: ActivityItem[] = [];

      // Animal registrations
      for (const animal of animals) {
        result.push({
          id: `registration-${animal.id}`,
          animalId: animal.id,
          tagId: animal.tagId,
          title: "Animal registered",
          description: `${animal.breed} (${animal.sex}) registered at ${animal.recordedLocation}.`,
          actor: animal.currentOwner,
          timestamp: animal.registeredAt,
          category: "registration",
          status: "Completed",
        });
      }

      // Movement requests and their reviews
      for (const movement of movements as MovementRecord[]) {
        const animal = animalMap.get(movement.animalId.toString());
        const tagId = animal?.tagId ?? `Animal #${movement.animalId}`;

        result.push({
          id: `movement-request-${movement.id}`,
          animalId: movement.animalId,
          tagId,
          title: "Movement requested",
          description: `Requested movement from ${movement.fromLocation} to ${movement.toLocation}.`,
          actor: movement.requestedBy,
          timestamp: movement.requestedAt,
          category: "movement",
          status: movement.status === 0
            ? "Pending"
            : movement.status === 1
              ? "Approved"
              : "Rejected",
        });

        if (movement.status === 1 || movement.status === 2) {
          result.push({
            id: `movement-review-${movement.id}`,
            animalId: movement.animalId,
            tagId,
            title: movement.status === 1
              ? "Movement approved"
              : "Movement rejected",
            description: movement.status === 1
              ? `Movement to ${movement.toLocation} was approved.`
              : `Movement to ${movement.toLocation} was rejected.`,
            actor: movement.reviewedBy,
            timestamp: movement.reviewedAt,
            category: "movement",
            status: movement.status === 1 ? "Approved" : "Rejected",
          });
        }
      }

      // Ownership transfers and their individual stages
      for (const transfer of transfers as OwnershipTransferRecord[]) {
        const animal = animalMap.get(transfer.animalId.toString());
        const tagId = animal?.tagId ?? `Animal #${transfer.animalId}`;

        result.push({
          id: `transfer-initiation-${transfer.id}`,
          animalId: transfer.animalId,
          tagId,
          title: "Ownership transfer initiated",
          description: `Proposed transfer from ${shortenAddress(
            transfer.previousOwner,
          )} to ${shortenAddress(transfer.proposedNewOwner)}.`,
          actor: transfer.previousOwner,
          timestamp: transfer.initiatedAt,
          category: "ownership",
          status: transfer.status === 0
            ? "Pending"
            : transfer.status === 1
              ? "Approved"
              : "Rejected",
        });

        if (transfer.buyerAccepted && transfer.acceptedAt > 0n) {
          result.push({
            id: `transfer-acceptance-${transfer.id}`,
            animalId: transfer.animalId,
            tagId,
            title: "Buyer accepted ownership transfer",
            description: "The proposed buyer accepted the transfer.",
            actor: transfer.proposedNewOwner,
            timestamp: transfer.acceptedAt,
            category: "ownership",
            status: "Completed",
          });
        }

        if (transfer.status === 1 || transfer.status === 2) {
          result.push({
            id: `transfer-review-${transfer.id}`,
            animalId: transfer.animalId,
            tagId,
            title: transfer.status === 1
              ? "Ownership transfer approved"
              : "Ownership transfer rejected",
            description: transfer.status === 1
              ? "The officer approved the ownership transfer."
              : "The officer rejected the ownership transfer.",
            actor: transfer.reviewedBy,
            timestamp: transfer.reviewedAt,
            category: "ownership",
            status: transfer.status === 1 ? "Approved" : "Rejected",
          });
        }
      }

      result.sort((a, b) => {
        if (a.timestamp > b.timestamp) return -1;
        if (a.timestamp < b.timestamp) return 1;
        return 0;
      });

      setActivities(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load activity history.",
      );
    } finally {
      setLoading(false);
    }
  }, [connected]);

useEffect(() => {
  const timer = window.setTimeout(() => {
    void loadActivities();
  }, 0);

  return () => window.clearTimeout(timer);
}, [loadActivities]);

  const filteredActivities = useMemo(() => {
    if (filter === "All") return activities;

    const categoryMap = {
      Registration: "registration",
      Movement: "movement",
      Ownership: "ownership",
    } as const;

    return activities.filter(
      (activity) => activity.category === categoryMap[filter],
    );
  }, [activities, filter]);

  const registrationCount = activities.filter(
    (item) => item.category === "registration",
  ).length;

  const movementCount = activities.filter(
    (item) => item.category === "movement",
  ).length;

  const ownershipCount = activities.filter(
    (item) => item.category === "ownership",
  ).length;

  if (!connected || !isContractConfigured()) {
    return (
      <div className="page-content">
        <div className="page-heading">
          <div>
            <span className="eyebrow">CATTLETRACE RECORDS</span>
            <h1>Activity History</h1>
            <p>View recorded livestock activities and blockchain events.</p>
          </div>
        </div>

        <div className="empty-state">
          <Activity size={38} />
          <h3>Blockchain connection required</h3>
          <p>
            Connect MetaMask to Sepolia and configure the deployed CattleTrace
            contract to view activity history.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-content">
      <div className="page-heading">
        <div>
          <span className="eyebrow">CATTLETRACE RECORDS</span>
          <h1>Activity History</h1>
          
          
          <p>
            A chronological record of livestock registrations, movements and
            ownership changes.
            </p>
            <p className="activity-wallet">
            Connected wallet: {shortenAddress(walletAddress || null)}
            </p>
        </div>

        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => void loadActivities()}
          disabled={loading}
        >
          <RefreshCw size={16} className={loading ? "spin" : ""} />
          Refresh
        </button>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">
            <Activity size={20} />
          </div>
          <div>
            <span>Total activities</span>
            <strong>{activities.length}</strong>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">
            <Beef size={20} />
          </div>
          <div>
            <span>Registered animals</span>
            <strong>{registrationCount}</strong>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">
            
            <MapPin size={19} />
          </div>
          <div>
            <span>Movement activities</span>
            <strong>{movementCount}</strong>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon">
            <ArrowLeftRight size={20} />
          </div>
          <div>
            <span>Ownership activities</span>
            <strong>{ownershipCount}</strong>
          </div>
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          <AlertCircleIcon />
          <span>{error}</span>
        </div>
      )}

      <div className="section-heading">
        <div>
          <h2>Blockchain activity</h2>
          <p>Latest recorded activities appear first.</p>
        </div>

        <div className="filter-tabs">
          {(["All", "Registration", "Movement", "Ownership"] as const).map(
            (item) => (
              <button
                key={item}
                type="button"
                className={filter === item ? "active" : ""}
                onClick={() => setFilter(item)}
              >
                {item}
              </button>
            ),
          )}
        </div>
      </div>

      {loading ? (
        <div className="empty-state">
          <RefreshCw className="spin" size={28} />
          <p>Loading blockchain activity...</p>
        </div>
      ) : filteredActivities.length === 0 ? (
        <div className="empty-state">
          <Clock size={34} />
          <h3>No activities found</h3>
          <p>Recorded activities will appear here when transactions occur.</p>
        </div>
      ) : (
        <div className="activity-list">
          {filteredActivities.map((item) => (
            <article className="activity-item" key={item.id}>
              <div className="activity-icon">
                {item.category === "registration" && <Beef size={19} />}
                {item.category === "movement" && <MapPin size={19} />}
                {item.category === "ownership" && (
                  <ArrowLeftRight size={19} />
                )}
              </div>

              <div className="activity-details">
                <div className="activity-title-row">
                  <h3>{item.title}</h3>
                  <span className={`status-badge ${statusClass(item.status)}`}>
                    {item.status}
                  </span>
                </div>

                <p>{item.description}</p>

                <div className="activity-meta">
                  <span>Tag: {item.tagId}</span>
                  <span>Animal ID: #{item.animalId.toString()}</span>
                  <span>Actor: {shortenAddress(item.actor)}</span>
                  <span>{formatDate(item.timestamp)}</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="blockchain-note">
        <ShieldCheck size={18} />
        <span>
          These records are retrieved from the CattleTrace smart contract on
          Sepolia. Activity timestamps represent recorded blockchain data.
        </span>
      </div>
    </div>
  );
}


function AlertCircleIcon() {
  return <XCircle size={18} />;
}