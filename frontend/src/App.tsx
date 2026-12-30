import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";

import {
  LayoutDashboard,
  Beef,
  MapPin,
  ArrowLeftRight,
  History,
  Settings,
  Bell,
  Menu,
  X,
  Wallet,
  ChevronDown,
  Plus,
  ArrowUpRight,
  Activity,
  ShieldCheck,
  Clock,
  MoreHorizontal,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  UserPlus,
  UserPlus2,
} from "lucide-react";

import {
  getConnectedRole,
  getRegisteredAnimals,
  isContractConfigured,
  registerAsOwner,
  registerAnimal,
  SEPOLIA_CHAIN_ID,
  type AnimalRecord,
  type UserRole,
  type RegisterAnimalInput,
} from "./lib/cattletrace";

import type { Address } from "viem";
import "./App.css";

type Page =
  | "Dashboard"
  | "Animal Registry"
  | "Movement Tracking"
  | "Ownership Transfers"
  | "Activity History";

interface EthereumProvider {
  request: (args: {
    method: string;
    params?: unknown[];
  }) => Promise<unknown>;

  on?: (
    event: string,
    handler: (...args: unknown[]) => void,
  ) => void;

  removeListener?: (
    event: string,
    handler: (...args: unknown[]) => void,
  ) => void;
}

declare global {
  interface Window {
    ethereum?: EthereumProvider;
  }
}

const navigation = [
  { name: "Dashboard" as Page, icon: LayoutDashboard },
  { name: "Animal Registry" as Page, icon: Beef },
  { name: "Movement Tracking" as Page, icon: MapPin },
  { name: "Ownership Transfers" as Page, icon: ArrowLeftRight },
  { name: "Activity History" as Page, icon: History },
];

function shortAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function formatDate(timestamp: bigint) {
  if (timestamp === 0n) return "Not recorded";

  return new Date(Number(timestamp) * 1000).toLocaleDateString();
}

function App() {
  const [activePage, setActivePage] = useState<Page>("Dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [walletAddress, setWalletAddress] = useState<Address | "">("");
  const [networkName, setNetworkName] = useState("");
  const [role, setRole] = useState<UserRole | "Unknown">("Unknown");

  const [animals, setAnimals] = useState<AnimalRecord[]>([]);
  const [loadingAnimals, setLoadingAnimals] = useState(false);

  const [connecting, setConnecting] = useState(false);
  const [registeringOwner, setRegisteringOwner] = useState(false);
  const [registeringAnimal, setRegisteringAnimal] = useState(false);

  const [walletError, setWalletError] = useState("");
  const [contractError, setContractError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const contractConfigured = isContractConfigured();

  const loadContractData = useCallback(
    async (account: Address) => {
      if (!contractConfigured) {
        setRole("Unknown");
        setContractError(
          "The contract address has not been configured yet. Blockchain integration will become available after deployment.",
        );
        return;
      }

      setLoadingAnimals(true);
      setContractError("");

      try {
        const [detectedRole, registeredAnimals] = await Promise.all([
          getConnectedRole(account),
          getRegisteredAnimals(),
        ]);

        setRole(detectedRole);
        setAnimals(registeredAnimals);
      } catch (error) {
        setContractError(
          error instanceof Error
            ? error.message
            : "Unable to retrieve CattleTrace records.",
        );
      } finally {
        setLoadingAnimals(false);
      }
    },
    [contractConfigured],
  );

  const connectWallet = useCallback(async () => {
    setWalletError("");
    setSuccessMessage("");

    if (!window.ethereum) {
      setWalletError(
        "MetaMask was not detected. Please install the MetaMask browser extension.",
      );
      return;
    }

    try {
      setConnecting(true);

      const accounts = (await window.ethereum.request({
        method: "eth_requestAccounts",
      })) as string[];

      if (!accounts.length) {
        throw new Error("No wallet account was returned.");
      }

      const account = accounts[0] as Address;

      setWalletAddress(account);

      const chainId = (await window.ethereum.request({
        method: "eth_chainId",
      })) as string;

      if (Number(chainId) !== SEPOLIA_CHAIN_ID) {
        setNetworkName("Wrong network");
        setRole("Unknown");
        setWalletError("Please switch MetaMask to the Sepolia test network.");
        return;
      }

      setNetworkName("Sepolia");

      await loadContractData(account);
    } catch (error) {
      setWalletError(
        error instanceof Error
          ? error.message
          : "Wallet connection failed.",
      );
    } finally {
      setConnecting(false);
    }
  }, [loadContractData]);

  async function switchToSepolia() {
    if (!window.ethereum) return;

    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0xaa36a7" }],
      });

      setNetworkName("Sepolia");
      setWalletError("");

      if (walletAddress) {
        await loadContractData(walletAddress);
      }
    } catch {
      setWalletError(
        "Unable to switch network. Please select Sepolia in MetaMask.",
      );
    }
  }

  const refreshData = useCallback(async () => {
    if (!walletAddress) return;

    setSuccessMessage("");
    await loadContractData(walletAddress);
  }, [walletAddress, loadContractData]);

  async function becomeOwner() {
    setWalletError("");
    setSuccessMessage("");

    try {
      setRegisteringOwner(true);

      const hash = await registerAsOwner();

      setSuccessMessage(
        `Owner registration confirmed. Transaction: ${shortAddress(hash)}`,
      );

      if (walletAddress) {
        await loadContractData(walletAddress);
      }
    } catch (error) {
      setWalletError(
        error instanceof Error
          ? error.message
          : "Owner registration failed.",
      );
    } finally {
      setRegisteringOwner(false);
    }
  }

  async function handleRegisterAnimal(input: RegisterAnimalInput) {
  setWalletError("");
  setContractError("");
  setSuccessMessage("");

  setRegisteringAnimal(true);

  try {
    // Submit registration and wait for blockchain confirmation.
    const hash = await registerAnimal(input);

    // Registration is successful once the transaction is confirmed.
    setSuccessMessage(
      `Animal registration confirmed. Transaction: ${shortAddress(hash)}`,
    );

    // Refresh the registry separately.
    if (walletAddress) {
      try {
        await loadContractData(walletAddress);
      } catch {
        setContractError(
          "Registration succeeded, but the animal registry could not refresh. Please refresh the registry.",
        );
      }
    }
  } catch (error) {
    setWalletError(
      error instanceof Error
        ? error.message
        : "Animal registration failed.",
    );
  } finally {
    setRegisteringAnimal(false);
  }
}

  // Detect account and network changes in MetaMask.
  useEffect(() => {
    const provider = window.ethereum;

    if (!provider?.on) return;

    const handleAccountsChanged = (...args: unknown[]) => {
      const accounts = args[0] as string[];

      setAnimals([]);
      setRole("Unknown");
      setSuccessMessage("");

      if (!accounts?.length) {
        setWalletAddress("");
        setNetworkName("");
        return;
      }

      setWalletAddress(accounts[0] as Address);

      void provider.request({ method: "eth_chainId" }).then((chain) => {
        if (Number(chain) === SEPOLIA_CHAIN_ID) {
          setNetworkName("Sepolia");
          void loadContractData(accounts[0] as Address);
        } else {
          setNetworkName("Wrong network");
          setRole("Unknown");
        }
      });
    };

    const handleChainChanged = (...args: unknown[]) => {
      const chainId = args[0] as string;

      setAnimals([]);
      setRole("Unknown");

      if (Number(chainId) === SEPOLIA_CHAIN_ID) {
        setNetworkName("Sepolia");

        if (walletAddress) {
          void loadContractData(walletAddress);
        }
      } else {
        setNetworkName("Wrong network");
      }
    };

    provider.on("accountsChanged", handleAccountsChanged);
    provider.on("chainChanged", handleChainChanged);

    return () => {
      provider.removeListener?.("accountsChanged", handleAccountsChanged);
      provider.removeListener?.("chainChanged", handleChainChanged);
    };
  }, [walletAddress, loadContractData]);

  function renderContent() {
    if (activePage === "Animal Registry") {
      return (
        <AnimalRegistry
          animals={animals}
          loading={loadingAnimals}
          onRefresh={refreshData}
          connected={Boolean(walletAddress)}
          role={role}
          onRegisterAnimal={handleRegisterAnimal}
          registering={registeringAnimal}
        />
      );
    }

    if (activePage === "Movement Tracking") {
      return (
        <EmptyPage
          title="Movement Tracking"
          description="Monitor animal movements, submit movement requests and review officer decisions."
          icon={<MapPin size={25} />}
        />
      );
    }

    if (activePage === "Ownership Transfers") {
      return (
        <EmptyPage
          title="Ownership Transfers"
          description="Initiate ownership transfers, accept buyer requests and manage officer approvals."
          icon={<ArrowLeftRight size={25} />}
        />
      );
    }

    if (activePage === "Activity History") {
      return (
        <EmptyPage
          title="Activity History"
          description="Explore the recorded history of animal registrations, movements and ownership changes."
          icon={<History size={25} />}
        />
      );
    }

    return (
      <Dashboard
        animals={animals}
        loading={loadingAnimals}
        onNavigate={setActivePage}
      />
    );
  }

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div
          className="mobile-overlay"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-icon">
            <Beef size={25} />
          </div>

          <div>
            <h2>CattleTrace</h2>
            <span>Livestock management</span>
          </div>

          <button
            className="mobile-close"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={20} />
          </button>
        </div>

        <div className="workspace-label">WORKSPACE</div>

        <nav className="navigation">
          {navigation.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.name}
                className={`nav-item ${
                  activePage === item.name ? "active" : ""
                }`}
                onClick={() => {
                  setActivePage(item.name);
                  setSidebarOpen(false);
                }}
              >
                <Icon size={19} />
                <span>{item.name}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="security-card">
            <div className="security-icon">
              <ShieldCheck size={19} />
            </div>

            <strong>Blockchain secured</strong>
            <p>Records are transparently verifiable on the blockchain.</p>
          </div>

          <button className="nav-item">
            <Settings size={19} />
            <span>Settings</span>
          </button>

          <div className="sidebar-footer">
            <div className="footer-avatar">CT</div>
            <div>
              <strong>CattleTrace</strong>
              <span>Version 1.0</span>
            </div>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={22} />
            </button>

            <div className="breadcrumb">
              <span>Workspace</span>
              <span className="breadcrumb-divider">/</span>
              <strong>{activePage}</strong>
            </div>
          </div>

          <div className="topbar-actions">
            <div className="network-indicator">
              <span
                className={`network-dot ${
                  networkName === "Sepolia" ? "connected" : ""
                }`}
              />
              {networkName || "Wallet not connected"}
            </div>

            <button className="icon-button" aria-label="Notifications">
              <Bell size={19} />
            </button>

            {walletAddress ? (
              <button
                className="wallet-button connected-wallet"
                onClick={
                  networkName === "Wrong network"
                    ? switchToSepolia
                    : undefined
                }
              >
                <span className="wallet-dot" />
                {shortAddress(walletAddress)}
                <ChevronDown size={15} />
              </button>
            ) : (
              <button
                className="wallet-button"
                onClick={connectWallet}
                disabled={connecting}
              >
                <Wallet size={17} />
                {connecting ? "Connecting..." : "Connect Wallet"}
              </button>
            )}
          </div>
        </header>

        {walletError && (
          <div className="wallet-alert">
            <AlertCircle size={17} />
            <span>{walletError}</span>
            <button onClick={() => setWalletError("")}>
              <X size={16} />
            </button>
          </div>
        )}

        {contractError && (
          <div className="wallet-alert">
            <AlertCircle size={17} />
            <span>{contractError}</span>
            <button onClick={() => setContractError("")}>
              <X size={16} />
            </button>
          </div>
        )}

        {successMessage && (
          <div className="notice">
            <CheckCircle2 size={18} />
            <div>
              <strong>Transaction successful</strong>
              <span>{successMessage}</span>
            </div>
          </div>
        )}

        <div className="page-content">
          {renderContent()}

          {walletAddress && (
            <section className="panel" style={{ marginTop: 20 }}>
              <div className="panel-heading">
                <div>
                  <h3>Connected blockchain identity</h3>
                  <p>Your permissions are read directly from the contract.</p>
                </div>

                <ShieldCheck size={22} />
              </div>

              <div style={{ padding: "8px 0" }}>
                <p>
                  <strong>Wallet:</strong> {shortAddress(walletAddress)}
                </p>

                <p>
                  <strong>Network:</strong> {networkName}
                </p>

                <p>
                  <strong>Contract role:</strong>{" "}
                  {role === "Unknown" ? "Not available" : role}
                </p>

                {contractConfigured && role === "Public User" && (
                  <button
                    className="primary-button"
                    onClick={becomeOwner}
                    disabled={registeringOwner}
                  >
                    <UserPlus size={17} />
                    {registeringOwner
                      ? "Registering..."
                      : "Register as livestock owner"}
                  </button>
                )}
              </div>
            </section>
          )}
        </div>

        <footer className="page-footer">
          <span>
            © 2026 CattleTrace. Livestock records on the blockchain.
          </span>

          <span>
            <span className="footer-status" />
            {contractConfigured
              ? "Contract configured"
              : "Awaiting contract deployment"}
          </span>
        </footer>
      </main>
    </div>
  );
}

function Dashboard({
  animals,
  loading,
  onNavigate,
}: {
  animals: AnimalRecord[];
  loading: boolean;
  onNavigate: (page: Page) => void;
}) {
  const activeAnimals = animals.filter((animal) => animal.status === 0).length;

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">OVERVIEW</div>
          <h1>Dashboard</h1>
          <p>Welcome to CattleTrace. Here's an overview of livestock records.</p>
        </div>

        <div className="heading-date">
          <Clock size={16} />
          {new Date().toLocaleDateString()}
        </div>
      </div>

      <div className="notice">
        <ShieldCheck size={18} />
        <div>
          <strong>Blockchain data</strong>
          <span>
            Dashboard figures are calculated from records retrieved from
            CattleTrace.
          </span>
        </div>
      </div>

      <section className="stats-grid">
        <StatCard
          title="Registered Animals"
          value={loading ? "..." : animals.length.toString()}
          change="On-chain records"
          icon={<Beef size={20} />}
        />

        <StatCard
          title="Active Animals"
          value={loading ? "..." : activeAnimals.toString()}
          change="Active status"
          positive
          icon={<Activity size={20} />}
        />

        <StatCard
          title="Movement Requests"
          value="—"
          change="See movement tracking"
          icon={<MapPin size={20} />}
        />

        <StatCard
          title="Ownership Transfers"
          value="—"
          change="See ownership transfers"
          icon={<ArrowLeftRight size={20} />}
        />
      </section>

      <div className="dashboard-grid">
        <section className="panel recent-panel">
          <div className="panel-heading">
            <div>
              <h3>Recently registered animals</h3>
              <p>Latest livestock added to the registry</p>
            </div>

            <button
              className="text-button"
              onClick={() => onNavigate("Animal Registry")}
            >
              View registry <ArrowUpRight size={15} />
            </button>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ANIMAL</th>
                  <th>BREED</th>
                  <th>LOCATION</th>
                  <th>STATUS</th>
                </tr>
              </thead>

              <tbody>
                {[...animals].reverse().slice(0, 4).map((animal) => (
                  <tr key={animal.id.toString()}>
                    <td>
                      <div className="animal-cell">
                        <div className="animal-avatar">
                          <Beef size={17} />
                        </div>

                        <div>
                          <strong>
                            CT-{animal.id.toString().padStart(4, "0")}
                          </strong>
                          <span>{animal.tagId}</span>
                        </div>
                      </div>
                    </td>

                    <td>{animal.breed}</td>
                    <td>{animal.recordedLocation}</td>

                    <td>
                      <span
                        className={`status-badge ${
                          animal.status === 0
                            ? "status-active"
                            : "status-inactive"
                        }`}
                      >
                        {animal.status === 0 ? "Active" : "Inactive"}
                      </span>
                    </td>
                  </tr>
                ))}

                {!loading && animals.length === 0 && (
                  <tr>
                    <td colSpan={4}>No animal records are available.</td>
                  </tr>
                )}

                {loading && (
                  <tr>
                    <td colSpan={4}>Loading blockchain records...</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel activity-panel">
          <div className="panel-heading">
            <div>
              <h3>System information</h3>
              <p>Current blockchain connection</p>
            </div>

            <MoreHorizontal size={20} />
          </div>

          <div className="activity-list">
            <ActivityItem
              icon={<ShieldCheck size={16} />}
              title="Smart contract"
              detail="CattleTrace"
              time="Sepolia"
            />

            <ActivityItem
              icon={<Beef size={16} />}
              title="Registered animals"
              detail={`${animals.length} records retrieved`}
              time="On-chain"
            />

            <ActivityItem
              icon={<Activity size={16} />}
              title="Active animals"
              detail={`${activeAnimals} active records`}
              time="On-chain"
            />
          </div>
        </section>
      </div>

      <section className="quick-actions">
        <div>
          <h3>Quick actions</h3>
          <p>Common livestock management operations</p>
        </div>

        <div className="quick-action-grid">
          <QuickAction
            icon={<Plus size={19} />}
            title="Register animal"
            description="Add a new animal record"
            onClick={() => onNavigate("Animal Registry")}
          />

          <QuickAction
            icon={<MapPin size={19} />}
            title="Record movement"
            description="Submit an animal movement"
            onClick={() => onNavigate("Movement Tracking")}
          />

          <QuickAction
            icon={<ArrowLeftRight size={19} />}
            title="Transfer ownership"
            description="Start an ownership transfer"
            onClick={() => onNavigate("Ownership Transfers")}
          />
        </div>
      </section>
    </>
  );
}

function AnimalRegistry({
  animals,
  loading,
  onRefresh,
  connected,
  role,
  onRegisterAnimal,
  registering,
}: {
  animals: AnimalRecord[];
  loading: boolean;
  onRefresh: () => void;
  connected: boolean;
  role: UserRole | "Unknown";
  onRegisterAnimal: (input: RegisterAnimalInput) => Promise<void>;
  registering: boolean;
}) {
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [tagId, setTagId] = useState("");
  const [breed, setBreed] = useState("");
  const [sex, setSex] = useState("Female");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [initialOwner, setInitialOwner] = useState("");
  const [recordedLocation, setRecordedLocation] = useState("");

  const [formError, setFormError] = useState("");

  const isOfficer = role === "Officer" || role === "Administrator";

  const filteredAnimals = animals.filter((animal) => {
    const query = search.toLowerCase();

    return (
      animal.tagId.toLowerCase().includes(query) ||
      animal.breed.toLowerCase().includes(query) ||
      animal.currentOwner.toLowerCase().includes(query) ||
      animal.recordedLocation.toLowerCase().includes(query) ||
      animal.id.toString().includes(query)
    );
  });

  async function submitRegistration(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");

    if (!tagId.trim() || !breed.trim() || !dateOfBirth || !recordedLocation.trim()) {
      setFormError("Please complete all required fields.");
      return;
    }

    if (!initialOwner.trim()) {
      setFormError("Enter the initial owner's wallet address.");
      return;
    }

    if (!/^0x[a-fA-F0-9]{40}$/.test(initialOwner.trim())) {
      setFormError("Enter a valid Ethereum wallet address.");
      return;
    }

    const today = new Date();
const todayString = [
  today.getFullYear(),
  String(today.getMonth() + 1).padStart(2, "0"),
  String(today.getDate()).padStart(2, "0"),
].join("-");

if (!dateOfBirth || dateOfBirth > todayString) {
  setFormError("Enter a valid date of birth that is not in the future.");
  return;
}

    try {
      await onRegisterAnimal({
        tagId: tagId.trim(),
        breed: breed.trim(),
        sex,
        //dateOfBirth: BigInt(Math.floor(birthDate.getTime() / 1000)),
        //dateOfBirth: Math.floor(birthDate.getTime() / 1000).toString(),
        dateOfBirth,
        initialOwner: initialOwner.trim() as Address,
        recordedLocation: recordedLocation.trim(),
      });

      setTagId("");
      setBreed("");
      setSex("Female");
      setDateOfBirth("");
      setInitialOwner("");
      setRecordedLocation("");
      setShowForm(false);
    } catch {
      // The parent component displays the transaction error.
    }
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">LIVESTOCK MANAGEMENT</div>
          <h1>Animal Registry</h1>
          <p>Browse livestock records retrieved from the blockchain.</p>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {isOfficer && (
            <button
              className="primary-button"
              onClick={() => {
                setShowForm((current) => !current);
                setFormError("");
              }}
              disabled={!connected || !isContractConfigured()}
            >
              <Plus size={17} />
              {showForm ? "Close form" : "Register animal"}
            </button>
          )}

          <button
            className="filter-button"
            onClick={onRefresh}
            disabled={!connected || loading}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>
      </div>

      {!connected && (
        <div className="notice">
          <Wallet size={18} />
          <div>
            <strong>Wallet connection required</strong>
            <span>Connect MetaMask to retrieve blockchain animal records.</span>
          </div>
        </div>
      )}

      {connected && !isOfficer && (
        <div className="notice">
          <ShieldCheck size={18} />
          <div>
            <strong>Read-only registry access</strong>
            <span>
              Animal registration is restricted to authorized livestock
              officers and administrators.
            </span>
          </div>
        </div>
      )}

      {showForm && isOfficer && (
        <section className="panel" style={{ marginBottom: 20 }}>
          <div className="panel-heading">
            <div>
              <h3>Register a new animal</h3>
              <p>
                Enter the animal details after physically verifying its ear tag.
              </p>
            </div>

            <UserPlus2 size={22} />
          </div>

          <form
            onSubmit={submitRegistration}
            style={{
              padding: "12px 0 8px",
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 16,
            }}
          >
            <FormField label="Ear tag ID" required>
              <input
                value={tagId}
                onChange={(event) => setTagId(event.target.value)}
                placeholder="e.g. RW-KGL-0001"
                required
              />
            </FormField>

            <FormField label="Breed" required>
              <input
                value={breed}
                onChange={(event) => setBreed(event.target.value)}
                placeholder="e.g. Ankole"
                required
              />
            </FormField>

            <FormField label="Sex" required>
              <select
                value={sex}
                onChange={(event) => setSex(event.target.value)}
                required
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
              </select>
            </FormField>

            <FormField label="Date of birth" required>
              <input
                type="date"
                value={dateOfBirth}
                onChange={(event) => setDateOfBirth(event.target.value)}
                max={new Date().toISOString().split("T")[0]}
                required
              />
            </FormField>

            <FormField label="Initial owner's wallet address" required>
              <input
                value={initialOwner}
                onChange={(event) => setInitialOwner(event.target.value)}
                placeholder="0x..."
                required
              />
            </FormField>

            <FormField label="Recorded location" required>
              <input
                value={recordedLocation}
                onChange={(event) => setRecordedLocation(event.target.value)}
                placeholder="e.g. Kicukiro, Kigali"
                required
              />
            </FormField>

            {formError && (
              <div
                style={{
                  gridColumn: "1 / -1",
                  color: "#b42318",
                  background: "#fff1f0",
                  padding: 12,
                  borderRadius: 8,
                  fontSize: 13,
                }}
              >
                <AlertCircle
                  size={15}
                  style={{ verticalAlign: "middle", marginRight: 7 }}
                />
                {formError}
              </div>
            )}

            <div
              style={{
                gridColumn: "1 / -1",
                display: "flex",
                justifyContent: "flex-end",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                className="filter-button"
                onClick={() => {
                  setShowForm(false);
                  setFormError("");
                }}
                disabled={registering}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="primary-button"
                disabled={registering}
              >
                {registering ? (
                  <>
                    <RefreshCw size={16} />
                    Waiting for confirmation...
                  </>
                ) : (
                  <>
                    <Plus size={17} />
                    Register on blockchain
                  </>
                )}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="notice">
        <ShieldCheck size={18} />
        <div>
          <strong>On-chain animal records</strong>
          <span>
            Animal information is retrieved from the CattleTrace smart
            contract.
          </span>
        </div>
      </div>

      <section className="panel registry-panel">
        <div className="registry-toolbar">
          <div className="search-box">
            <Beef size={17} />

            <input
              placeholder="Search by animal ID, ear tag, breed or owner..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <button
            className="filter-button"
            onClick={onRefresh}
            disabled={!connected || loading}
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ANIMAL ID / EAR TAG</th>
                <th>BREED</th>
                <th>SEX</th>
                <th>OWNER WALLET</th>
                <th>LOCATION</th>
                <th>STATUS</th>
                <th>REGISTERED</th>
              </tr>
            </thead>

            <tbody>
              {filteredAnimals.map((animal) => (
                <tr key={animal.id.toString()}>
                  <td>
                    <div className="animal-cell">
                      <div className="animal-avatar">
                        <Beef size={17} />
                      </div>

                      <div>
                        <strong>
                          CT-{animal.id.toString().padStart(4, "0")}
                        </strong>
                        <span>{animal.tagId}</span>
                      </div>
                    </div>
                  </td>

                  <td>{animal.breed}</td>
                  <td>{animal.sex}</td>

                  <td className="wallet-address">
                    {shortAddress(animal.currentOwner)}
                  </td>

                  <td>{animal.recordedLocation}</td>

                  <td>
                    <span
                      className={`status-badge ${
                        animal.status === 0
                          ? "status-active"
                          : "status-inactive"
                      }`}
                    >
                      {animal.status === 0 ? "Active" : "Inactive"}
                    </span>
                  </td>

                  <td>{formatDate(animal.registeredAt)}</td>
                </tr>
              ))}

              {!loading && filteredAnimals.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    {animals.length === 0
                      ? "No animals have been registered on this contract yet."
                      : "No animals match your search."}
                  </td>
                </tr>
              )}

              {loading && (
                <tr>
                  <td colSpan={7}>Loading animal records from Sepolia...</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="table-footer">
          <span>
            Showing {filteredAnimals.length} of {animals.length} records
          </span>

          <span>Source: CattleTrace smart contract</span>
        </div>
      </section>
    </>
  );
}

function FormField({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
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
      {required && <span style={{ color: "#b42318" }}>*</span>}
      {children}
    </label>
  );
}

function StatCard({
  title,
  value,
  change,
  positive,
  icon,
}: {
  title: string;
  value: string;
  change: string;
  positive?: boolean;
  icon: ReactNode;
}) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{title}</span>
        <div className="stat-icon">{icon}</div>
      </div>

      <div className="stat-value">{value}</div>

      <div className={`stat-change ${positive ? "positive" : ""}`}>
        {positive ? <ArrowUpRight size={14} /> : <Activity size={14} />}
        {change}
      </div>
    </div>
  );
}

function ActivityItem({
  icon,
  title,
  detail,
  time,
}: {
  icon: ReactNode;
  title: string;
  detail: string;
  time: string;
}) {
  return (
    <div className="activity-item">
      <div className="activity-icon">{icon}</div>

      <div className="activity-copy">
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>

      <time>{time}</time>
    </div>
  );
}

function QuickAction({
  icon,
  title,
  description,
  onClick,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  onClick: () => void;
}) {
  return (
    <button className="quick-action" onClick={onClick}>
      <div className="quick-icon">{icon}</div>

      <div>
        <strong>{title}</strong>
        <span>{description}</span>
      </div>

      <ArrowUpRight size={17} className="quick-arrow" />
    </button>
  );
}

function EmptyPage({
  title,
  description,
  icon,
}: {
  title: string;
  description: string;
  icon: ReactNode;
}) {
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">LIVESTOCK MANAGEMENT</div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
      </div>

      <div className="coming-panel">
        <div className="coming-icon">{icon}</div>
        <h2>{title}</h2>

        <p>
          This section is being prepared for integration with the CattleTrace
          smart contract.
        </p>

        <div className="coming-status">
          <Clock size={15} /> Integration in progress
        </div>
      </div>
    </>
  );
}

export default App;