pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract FheHealth_NFT is ZamaEthereumConfig {
    
    struct HealthData {
        string patientId;              
        euint32 encryptedHealthData;   
        uint256 publicHealthMetric1;   
        uint256 publicHealthMetric2;   
        string medicalCondition;       
        address dataOwner;             
        uint256 timestamp;             
        uint32 decryptedHealthData;    
        bool isVerified;               
    }
    
    mapping(string => HealthData) public healthRecords;
    string[] public patientIds;
    
    event HealthDataCreated(string indexed patientId, address indexed dataOwner);
    event DecryptionVerified(string indexed patientId, uint32 decryptedValue);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createHealthRecord(
        string calldata patientId,
        string calldata medicalCondition,
        externalEuint32 encryptedHealthData,
        bytes calldata inputProof,
        uint256 publicHealthMetric1,
        uint256 publicHealthMetric2
    ) external {
        require(bytes(healthRecords[patientId].patientId).length == 0, "Health record already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedHealthData, inputProof)), "Invalid encrypted health data");
        
        healthRecords[patientId] = HealthData({
            patientId: patientId,
            encryptedHealthData: FHE.fromExternal(encryptedHealthData, inputProof),
            publicHealthMetric1: publicHealthMetric1,
            publicHealthMetric2: publicHealthMetric2,
            medicalCondition: medicalCondition,
            dataOwner: msg.sender,
            timestamp: block.timestamp,
            decryptedHealthData: 0,
            isVerified: false
        });
        
        FHE.allowThis(healthRecords[patientId].encryptedHealthData);
        FHE.makePubliclyDecryptable(healthRecords[patientId].encryptedHealthData);
        
        patientIds.push(patientId);
        emit HealthDataCreated(patientId, msg.sender);
    }
    
    function verifyHealthDataDecryption(
        string calldata patientId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(healthRecords[patientId].patientId).length > 0, "Health record does not exist");
        require(!healthRecords[patientId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(healthRecords[patientId].encryptedHealthData);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        healthRecords[patientId].decryptedHealthData = decodedValue;
        healthRecords[patientId].isVerified = true;
        
        emit DecryptionVerified(patientId, decodedValue);
    }
    
    function getEncryptedHealthData(string calldata patientId) external view returns (euint32) {
        require(bytes(healthRecords[patientId].patientId).length > 0, "Health record does not exist");
        return healthRecords[patientId].encryptedHealthData;
    }
    
    function getHealthRecord(string calldata patientId) external view returns (
        string memory medicalCondition,
        uint256 publicHealthMetric1,
        uint256 publicHealthMetric2,
        address dataOwner,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedHealthData
    ) {
        require(bytes(healthRecords[patientId].patientId).length > 0, "Health record does not exist");
        HealthData storage record = healthRecords[patientId];
        
        return (
            record.medicalCondition,
            record.publicHealthMetric1,
            record.publicHealthMetric2,
            record.dataOwner,
            record.timestamp,
            record.isVerified,
            record.decryptedHealthData
        );
    }
    
    function getAllPatientIds() external view returns (string[] memory) {
        return patientIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}