import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface HealthData {
  id: string;
  name: string;
  description: string;
  encryptedValue: number;
  publicValue1: number;
  publicValue2: number;
  timestamp: number;
  creator: string;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [healthData, setHealthData] = useState<HealthData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingData, setCreatingData] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newData, setNewData] = useState({ name: "", value: "", description: "" });
  const [selectedData, setSelectedData] = useState<HealthData | null>(null);
  const [showStats, setShowStats] = useState(true);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showFAQ, setShowFAQ] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [contractAddress, setContractAddress] = useState("");

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      try {
        await initialize();
      } catch (error) {
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setHealthData([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const dataList: HealthData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          dataList.push({
            id: businessId,
            name: businessData.name,
            description: businessData.description,
            encryptedValue: 0,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setHealthData(dataList);
    } catch (e) {
      console.error('Failed to load data:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setHealthData([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createData = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingData(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const dataValue = parseInt(newData.value) || 0;
      const businessId = `health-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, dataValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        0,
        0,
        newData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewData({ name: "", value: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Creation failed";
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingData(false); 
    }
  };

  const handleDecryptClick = async (dataId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(dataId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const handleCheckAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "System available" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const renderStats = () => {
    const totalData = healthData.length;
    const verifiedData = healthData.filter(d => d.isVerified).length;
    const totalCreators = new Set(healthData.map(d => d.creator)).size;
    
    return (
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon">📊</div>
          <div className="stat-number">{totalData}</div>
          <div className="stat-label">Total Data</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">✅</div>
          <div className="stat-number">{verifiedData}</div>
          <div className="stat-label">Verified</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">👥</div>
          <div className="stat-number">{totalCreators}</div>
          <div className="stat-label">Contributors</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon">🔐</div>
          <div className="stat-number">{healthData.filter(d => !d.isVerified).length}</div>
          <div className="stat-label">Encrypted</div>
        </div>
      </div>
    );
  };

  const renderLeaderboard = () => {
    const creatorCounts: {[key: string]: number} = {};
    healthData.forEach(data => {
      creatorCounts[data.creator] = (creatorCounts[data.creator] || 0) + 1;
    });
    
    const sortedCreators = Object.entries(creatorCounts)
      .map(([creator, count]) => ({ creator, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
    
    return (
      <div className="leaderboard">
        <h3>Top Contributors</h3>
        <div className="leaderboard-list">
          {sortedCreators.map((item, index) => (
            <div className="leaderboard-item" key={index}>
              <div className="rank">{index + 1}</div>
              <div className="creator-address">{item.creator.substring(0, 6)}...{item.creator.substring(38)}</div>
              <div className="data-count">{item.count} data</div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderFAQ = () => {
    const faqs = [
      { q: "What is FHE?", a: "Fully Homomorphic Encryption allows computation on encrypted data." },
      { q: "How is my data protected?", a: "Data is encrypted with FHE before being stored on-chain." },
      { q: "What data types are supported?", a: "Currently only integer values are supported for FHE operations." },
      { q: "How do I earn rewards?", a: "You earn tokens when research institutions use your encrypted data for computations." }
    ];
    
    return (
      <div className="faq-section">
        {faqs.map((faq, index) => (
          <div className="faq-item" key={index}>
            <div className="faq-question">{faq.q}</div>
            <div className="faq-answer">{faq.a}</div>
          </div>
        ))}
      </div>
    );
  };

  const renderSteps = () => {
    const steps = [
      { num: 1, title: "Connect Wallet", desc: "Link your Web3 wallet to begin" },
      { num: 2, title: "Encrypt Data", desc: "Upload and encrypt health data with FHE" },
      { num: 3, title: "Mint NFT", desc: "Create NFT representing your encrypted data" },
      { num: 4, title: "Grant Access", desc: "Authorize research institutions for FHE computation" },
      { num: 5, title: "Earn Rewards", desc: "Receive token rewards for data usage" }
    ];
    
    return (
      <div className="steps-wizard">
        {steps.map(step => (
          <div className="step-item" key={step.num}>
            <div className="step-number">{step.num}</div>
            <div className="step-content">
              <h4>{step.title}</h4>
              <p>{step.desc}</p>
            </div>
          </div>
        ))}
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="loading-spinner"></div>
      <p>Loading FHE Health...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="nav-ring">
        <div className="ring-center">
          <div className="center-logo">🔬</div>
          <div className="center-text">FHE Health</div>
        </div>
        
        <button className={`nav-btn ${showStats ? 'active' : ''}`} onClick={() => { setShowStats(true); setShowLeaderboard(false); setShowFAQ(false); setShowSteps(false); }}>
          <span className="nav-icon">📈</span>
          <span className="nav-text">Stats</span>
        </button>
        
        <button className={`nav-btn ${showLeaderboard ? 'active' : ''}`} onClick={() => { setShowStats(false); setShowLeaderboard(true); setShowFAQ(false); setShowSteps(false); }}>
          <span className="nav-icon">🏆</span>
          <span className="nav-text">Rank</span>
        </button>
        
        <button className={`nav-btn ${showFAQ ? 'active' : ''}`} onClick={() => { setShowStats(false); setShowLeaderboard(false); setShowFAQ(true); setShowSteps(false); }}>
          <span className="nav-icon">❓</span>
          <span className="nav-text">FAQ</span>
        </button>
        
        <button className={`nav-btn ${showSteps ? 'active' : ''}`} onClick={() => { setShowStats(false); setShowLeaderboard(false); setShowFAQ(false); setShowSteps(true); }}>
          <span className="nav-icon">🚀</span>
          <span className="nav-text">Steps</span>
        </button>
      </div>
      
      <div className="main-content">
        <header className="app-header">
          <div className="header-left">
            <h1>FheHealth NFT</h1>
            <p>Confidential Healthcare Data Union</p>
          </div>
          
          <div className="header-right">
            <div className="header-actions">
              <button 
                onClick={handleCheckAvailable} 
                className="check-btn"
              >
                Check System
              </button>
              <button 
                onClick={handleCreateClick} 
                className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
              >
                + New Data
              </button>
              <div className="wallet-connect">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
          </div>
        </header>
        
        <div className="content-area">
          {showStats && (
            <div className="stats-section">
              <h2>Health Data Dashboard</h2>
              {renderStats()}
            </div>
          )}
          
          {showLeaderboard && (
            <div className="leaderboard-section">
              <h2>Contributor Leaderboard</h2>
              {renderLeaderboard()}
            </div>
          )}
          
          {showFAQ && (
            <div className="faq-container">
              <h2>Frequently Asked Questions</h2>
              {renderFAQ()}
            </div>
          )}
          
          {showSteps && (
            <div className="steps-container">
              <h2>How It Works</h2>
              {renderSteps()}
            </div>
          )}
          
          <div className="data-section">
            <div className="section-header">
              <h2>Health Data Records</h2>
              <button 
                onClick={loadData} 
                className="refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
            
            {!isConnected && (
              <div className="connect-notice">
                <div className="notice-icon">🔐</div>
                <div className="notice-content">
                  <h4>Connect Wallet Required</h4>
                  <p>Connect your wallet to encrypt health data and decrypt verified records.</p>
                </div>
              </div>
            )}
            
            <div className="data-list">
              {healthData.length === 0 ? (
                <div className="no-data">
                  <p>No health data records found</p>
                  <button 
                    className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                    onClick={handleCreateClick}
                  >
                    {!isConnected ? "Connect Wallet" : "Create First Record"}
                  </button>
                </div>
              ) : healthData.map((data, index) => (
                <div 
                  className={`data-item ${selectedData?.id === data.id ? "selected" : ""} ${data.isVerified ? "verified" : ""}`} 
                  key={index}
                  onClick={() => setSelectedData(data)}
                >
                  <div className="data-header">
                    <div className="data-name">{data.name}</div>
                    <div className={`data-status ${data.isVerified ? "verified" : "encrypted"}`}>
                      {data.isVerified ? "✅ Verified" : "🔐 Encrypted"}
                    </div>
                  </div>
                  <div className="data-description">{data.description}</div>
                  <div className="data-meta">
                    <span>Creator: {data.creator.substring(0, 6)}...{data.creator.substring(38)}</span>
                    <span>Date: {new Date(data.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                  {data.isVerified && (
                    <div className="data-value">
                      Decrypted Value: {data.decryptedValue}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>New Health Data Record</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE Encryption</strong>
                <p>Health data will be encrypted with FHE (Integer only)</p>
              </div>
              
              <div className="form-group">
                <label>Record Name *</label>
                <input 
                  type="text" 
                  value={newData.name} 
                  onChange={(e) => setNewData({...newData, name: e.target.value})} 
                  placeholder="Enter record name..." 
                />
              </div>
              
              <div className="form-group">
                <label>Health Value (Integer) *</label>
                <input 
                  type="number" 
                  value={newData.value} 
                  onChange={(e) => setNewData({...newData, value: e.target.value})} 
                  placeholder="Enter integer value..." 
                  step="1"
                  min="0"
                />
                <div className="data-type-label">FHE Encrypted Integer</div>
              </div>
              
              <div className="form-group">
                <label>Description *</label>
                <textarea 
                  value={newData.description} 
                  onChange={(e) => setNewData({...newData, description: e.target.value})} 
                  placeholder="Enter description..." 
                  rows={3}
                />
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createData} 
                disabled={creatingData || isEncrypting || !newData.name || !newData.value || !newData.description} 
                className="submit-btn"
              >
                {creatingData || isEncrypting ? "Encrypting..." : "Create Record"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedData && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Health Data Details</h2>
              <button onClick={() => setSelectedData(null)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="data-info">
                <div className="info-item">
                  <span>Name:</span>
                  <strong>{selectedData.name}</strong>
                </div>
                <div className="info-item">
                  <span>Description:</span>
                  <strong>{selectedData.description}</strong>
                </div>
                <div className="info-item">
                  <span>Creator:</span>
                  <strong>{selectedData.creator.substring(0, 6)}...{selectedData.creator.substring(38)}</strong>
                </div>
                <div className="info-item">
                  <span>Created:</span>
                  <strong>{new Date(selectedData.timestamp * 1000).toLocaleDateString()}</strong>
                </div>
              </div>
              
              <div className="data-section">
                <h3>Encrypted Health Data</h3>
                
                <div className="data-row">
                  <div className="data-label">Health Value:</div>
                  <div className="data-value">
                    {selectedData.isVerified ? 
                      `${selectedData.decryptedValue} (Verified)` : 
                      "🔐 FHE Encrypted"
                    }
                  </div>
                  {!isConnected ? (
                    <button className="decrypt-btn disabled">
                      Connect to Decrypt
                    </button>
                  ) : !isInitialized ? (
                    <button className="decrypt-btn disabled">
                      Initializing...
                    </button>
                  ) : (
                    <button 
                      className={`decrypt-btn ${selectedData.isVerified ? 'decrypted' : ''}`}
                      onClick={() => handleDecryptClick(selectedData.id)}
                      disabled={fheIsDecrypting}
                    >
                      {fheIsDecrypting ? "Decrypting..." : selectedData.isVerified ? "✅ Verified" : "🔓 Decrypt"}
                    </button>
                  )}
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setSelectedData(null)} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="loading-spinner small"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;