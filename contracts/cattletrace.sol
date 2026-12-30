// SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title CattleTrace
 * @dev Livestock registration, movement and ownership tracking.
 */
contract CattleTrace is AccessControl {

    // --------------------------------------------------
    // ROLES
    // --------------------------------------------------

    bytes32 public constant OFFICER_ROLE =
        keccak256("OFFICER_ROLE");

    bytes32 public constant OWNER_ROLE =
        keccak256("OWNER_ROLE");

    // --------------------------------------------------
    // ENUMS
    // --------------------------------------------------

    enum AnimalStatus {
        Active,
        Inactive
    }

    enum MovementReason {
        Grazing,
        VeterinaryTreatment,
        Breeding,
        FarmRelocation,
        Sale,
        Other
    }

    enum MovementStatus {
        Pending,
        Approved,
        Rejected
    }

    enum TransferStatus {
        Pending,
        Approved,
        Rejected
    }

    // --------------------------------------------------
    // STRUCTS
    // --------------------------------------------------

    struct Animal {
        uint256 id;
        string tagId;
        string breed;
        string sex;
        uint64 dateOfBirth;
        address currentOwner;
        string recordedLocation;
        AnimalStatus status;
        uint256 registeredAt;
    }

    struct Movement {
        uint256 id;
        uint256 animalId;
        string fromLocation;
        string toLocation;
        MovementReason reason;
        bool ownershipTransferRequired;
        address requestedBy;
        uint256 requestedAt;
        address reviewedBy;
        uint256 reviewedAt;
        MovementStatus status;
    }

    struct OwnershipTransfer {
        uint256 id;
        uint256 animalId;
        address previousOwner;
        address proposedNewOwner;
        uint256 initiatedAt;
        bool buyerAccepted;
        uint256 acceptedAt;
        address reviewedBy;
        uint256 reviewedAt;
        TransferStatus status;
    }

    struct OwnershipRecord {
        uint256 transferId;
        address previousOwner;
        address newOwner;
        uint256 transferredAt;
    }

    // --------------------------------------------------
    // STATE VARIABLES
    // --------------------------------------------------

    uint256 private nextAnimalId = 1;
    uint256 private nextMovementId = 1;
    uint256 private nextTransferId = 1;

    mapping(uint256 => Animal) private animals;
    mapping(bytes32 => bool) private registeredTags;

    mapping(uint256 => Movement) private movements;
    mapping(uint256 => uint256[]) private animalMovements;
    mapping(uint256 => bool) private hasPendingMovement;

    mapping(uint256 => OwnershipTransfer) private ownershipTransfers;
    mapping(uint256 => uint256[]) private animalTransfers;
    mapping(uint256 => bool) private hasPendingTransfer;

    mapping(uint256 => OwnershipRecord[]) private ownershipHistory;

    // --------------------------------------------------
    // EVENTS
    // --------------------------------------------------

    event OfficerAdded(address indexed officer);
    event OfficerRemoved(address indexed officer);

    event OwnerRegistered(address indexed owner);

    event AnimalRegistered(
        uint256 indexed animalId,
        string tagId,
        address indexed initialOwner,
        address indexed registeredBy
    );

    event AnimalStatusUpdated(
        uint256 indexed animalId,
        AnimalStatus newStatus,
        address indexed updatedBy
    );

    event MovementRequested(
        uint256 indexed movementId,
        uint256 indexed animalId,
        address indexed requestedBy,
        string fromLocation,
        string toLocation,
        MovementReason reason,
        bool ownershipTransferRequired
    );

    event MovementApproved(
        uint256 indexed movementId,
        uint256 indexed animalId,
        address indexed reviewedBy
    );

    event MovementRejected(
        uint256 indexed movementId,
        uint256 indexed animalId,
        address indexed reviewedBy
    );

    event OwnershipTransferInitiated(
        uint256 indexed transferId,
        uint256 indexed animalId,
        address indexed previousOwner,
        address proposedNewOwner
    );

    event OwnershipTransferAccepted(
        uint256 indexed transferId,
        uint256 indexed animalId,
        address indexed buyer
    );

    event OwnershipTransferApproved(
        uint256 indexed transferId,
        uint256 indexed animalId,
        address indexed newOwner,
        address reviewedBy
    );

    event OwnershipTransferRejected(
        uint256 indexed transferId,
        uint256 indexed animalId,
        address indexed reviewedBy
    );

    // --------------------------------------------------
    // CUSTOM ERRORS
    // --------------------------------------------------

    error InvalidAddress();
    error InvalidTagId();
    error InvalidAnimalDetails();
    error AnimalAlreadyRegistered();
    error AnimalNotFound();

    error AnimalNotActive();
    error NotAnimalOwner();
    error InvalidDestination();
    error PendingMovementExists();
    error MovementNotFound();
    error MovementNotPending();

    error PendingMovementPreventsDeactivation();
    error PendingTransferPreventsDeactivation();

    error AlreadyRegisteredAsOwner();
    error BuyerCannotBeCurrentOwner();
    error PendingTransferExists();
    error TransferNotFound();
    error TransferNotPending();
    error NotProposedBuyer();
    error BuyerNotRegistered();
    error BuyerAlreadyAccepted();
    error BuyerHasNotAccepted();
    error PendingMovementPreventsTransfer();

    // --------------------------------------------------
    // CONSTRUCTOR
    // --------------------------------------------------

    constructor() {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    // --------------------------------------------------
    // OFFICER MANAGEMENT
    // --------------------------------------------------

    function addOfficer(
        address officer
    )
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (officer == address(0)) {
            revert InvalidAddress();
        }

        _grantRole(OFFICER_ROLE, officer);

        emit OfficerAdded(officer);
    }

    function removeOfficer(
        address officer
    )
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (officer == address(0)) {
            revert InvalidAddress();
        }

        _revokeRole(OFFICER_ROLE, officer);

        emit OfficerRemoved(officer);
    }

    // --------------------------------------------------
    // OWNER REGISTRATION
    // --------------------------------------------------

    function registerAsOwner()
        external
    {
        if (hasRole(OWNER_ROLE, msg.sender)) {
            revert AlreadyRegisteredAsOwner();
        }

        _grantRole(OWNER_ROLE, msg.sender);

        emit OwnerRegistered(msg.sender);
    }

    // --------------------------------------------------
    // ANIMAL REGISTRATION
    // --------------------------------------------------

    function registerAnimal(
        string calldata tagId,
        string calldata breed,
        string calldata sex,
        uint64 dateOfBirth,
        address initialOwner,
        string calldata recordedLocation
    )
        external
        onlyRole(OFFICER_ROLE)
        returns (uint256 animalId)
    {
        if (bytes(tagId).length == 0) {
            revert InvalidTagId();
        }

        if (
            initialOwner == address(0) ||
            bytes(breed).length == 0 ||
            bytes(sex).length == 0 ||
            bytes(recordedLocation).length == 0
        ) {
            revert InvalidAnimalDetails();
        }

        bytes32 tagHash = keccak256(bytes(tagId));

        if (registeredTags[tagHash]) {
            revert AnimalAlreadyRegistered();
        }

        animalId = nextAnimalId++;

        animals[animalId] = Animal({
            id: animalId,
            tagId: tagId,
            breed: breed,
            sex: sex,
            dateOfBirth: dateOfBirth,
            currentOwner: initialOwner,
            recordedLocation: recordedLocation,
            status: AnimalStatus.Active,
            registeredAt: block.timestamp
        });

        registeredTags[tagHash] = true;

        _grantRole(OWNER_ROLE, initialOwner);

        ownershipHistory[animalId].push(
            OwnershipRecord({
                transferId: 0,
                previousOwner: address(0),
                newOwner: initialOwner,
                transferredAt: block.timestamp
            })
        );

        emit AnimalRegistered(
            animalId,
            tagId,
            initialOwner,
            msg.sender
        );
    }

    // --------------------------------------------------
    // ANIMAL RECORD RETRIEVAL
    // --------------------------------------------------

    function getAnimal(
        uint256 animalId
    )
        external
        view
        returns (Animal memory)
    {
        if (animals[animalId].id == 0) {
            revert AnimalNotFound();
        }

        return animals[animalId];
    }

    // --------------------------------------------------
    // ANIMAL STATUS MANAGEMENT
    // --------------------------------------------------

    function updateAnimalStatus(
        uint256 animalId,
        AnimalStatus newStatus
    )
        external
        onlyRole(OFFICER_ROLE)
    {
        if (animals[animalId].id == 0) {
            revert AnimalNotFound();
        }

        if (
            newStatus == AnimalStatus.Inactive &&
            hasPendingMovement[animalId]
        ) {
            revert PendingMovementPreventsDeactivation();
        }

        if (
            newStatus == AnimalStatus.Inactive &&
            hasPendingTransfer[animalId]
        ) {
            revert PendingTransferPreventsDeactivation();
        }

        animals[animalId].status = newStatus;

        emit AnimalStatusUpdated(
            animalId,
            newStatus,
            msg.sender
        );
    }

    // --------------------------------------------------
    // MOVEMENT REQUEST
    // --------------------------------------------------

    function requestMovement(
        uint256 animalId,
        string calldata destination,
        MovementReason reason,
        bool ownershipTransferRequired
    )
        external
        returns (uint256 movementId)
    {
        Animal storage animal = animals[animalId];

        if (animal.id == 0) {
            revert AnimalNotFound();
        }

        if (animal.currentOwner != msg.sender) {
            revert NotAnimalOwner();
        }

        if (animal.status != AnimalStatus.Active) {
            revert AnimalNotActive();
        }

        if (
            bytes(destination).length == 0 ||
            keccak256(bytes(destination)) ==
            keccak256(bytes(animal.recordedLocation))
        ) {
            revert InvalidDestination();
        }

        if (hasPendingMovement[animalId]) {
            revert PendingMovementExists();
        }

        if (hasPendingTransfer[animalId]) {
            revert PendingTransferExists();
        }

        movementId = nextMovementId++;

        movements[movementId] = Movement({
            id: movementId,
            animalId: animalId,
            fromLocation: animal.recordedLocation,
            toLocation: destination,
            reason: reason,
            ownershipTransferRequired: ownershipTransferRequired,
            requestedBy: msg.sender,
            requestedAt: block.timestamp,
            reviewedBy: address(0),
            reviewedAt: 0,
            status: MovementStatus.Pending
        });

        animalMovements[animalId].push(movementId);

        hasPendingMovement[animalId] = true;

        emit MovementRequested(
            movementId,
            animalId,
            msg.sender,
            animal.recordedLocation,
            destination,
            reason,
            ownershipTransferRequired
        );
    }

    // --------------------------------------------------
    // MOVEMENT APPROVAL
    // --------------------------------------------------

    function approveMovement(
        uint256 movementId
    )
        external
        onlyRole(OFFICER_ROLE)
    {
        Movement storage movement = movements[movementId];

        if (movement.id == 0) {
            revert MovementNotFound();
        }

        if (movement.status != MovementStatus.Pending) {
            revert MovementNotPending();
        }

        Animal storage animal = animals[movement.animalId];

        movement.status = MovementStatus.Approved;
        movement.reviewedBy = msg.sender;
        movement.reviewedAt = block.timestamp;

        animal.recordedLocation = movement.toLocation;

        hasPendingMovement[movement.animalId] = false;

        emit MovementApproved(
            movementId,
            movement.animalId,
            msg.sender
        );
    }

    // --------------------------------------------------
    // MOVEMENT REJECTION
    // --------------------------------------------------

    function rejectMovement(
        uint256 movementId
    )
        external
        onlyRole(OFFICER_ROLE)
    {
        Movement storage movement = movements[movementId];

        if (movement.id == 0) {
            revert MovementNotFound();
        }

        if (movement.status != MovementStatus.Pending) {
            revert MovementNotPending();
        }

        movement.status = MovementStatus.Rejected;
        movement.reviewedBy = msg.sender;
        movement.reviewedAt = block.timestamp;

        hasPendingMovement[movement.animalId] = false;

        emit MovementRejected(
            movementId,
            movement.animalId,
            msg.sender
        );
    }

    // --------------------------------------------------
    // MOVEMENT RETRIEVAL
    // --------------------------------------------------

    function getMovement(
        uint256 movementId
    )
        external
        view
        returns (Movement memory)
    {
        if (movements[movementId].id == 0) {
            revert MovementNotFound();
        }

        return movements[movementId];
    }

    function getMovementHistory(
        uint256 animalId
    )
        external
        view
        returns (uint256[] memory)
    {
        if (animals[animalId].id == 0) {
            revert AnimalNotFound();
        }

        return animalMovements[animalId];
    }

    // --------------------------------------------------
    // OWNERSHIP TRANSFER INITIATION
    // --------------------------------------------------

    function initiateOwnershipTransfer(
        uint256 animalId,
        address proposedNewOwner
    )
        external
        returns (uint256 transferId)
    {
        Animal storage animal = animals[animalId];

        if (animal.id == 0) {
            revert AnimalNotFound();
        }

        if (animal.currentOwner != msg.sender) {
            revert NotAnimalOwner();
        }

        if (animal.status != AnimalStatus.Active) {
            revert AnimalNotActive();
        }

        if (proposedNewOwner == address(0)) {
            revert InvalidAddress();
        }

        if (proposedNewOwner == msg.sender) {
            revert BuyerCannotBeCurrentOwner();
        }

        if (hasPendingMovement[animalId]) {
            revert PendingMovementPreventsTransfer();
        }

        if (hasPendingTransfer[animalId]) {
            revert PendingTransferExists();
        }

        transferId = nextTransferId++;

        ownershipTransfers[transferId] = OwnershipTransfer({
            id: transferId,
            animalId: animalId,
            previousOwner: msg.sender,
            proposedNewOwner: proposedNewOwner,
            initiatedAt: block.timestamp,
            buyerAccepted: false,
            acceptedAt: 0,
            reviewedBy: address(0),
            reviewedAt: 0,
            status: TransferStatus.Pending
        });

        animalTransfers[animalId].push(transferId);

        hasPendingTransfer[animalId] = true;

        emit OwnershipTransferInitiated(
            transferId,
            animalId,
            msg.sender,
            proposedNewOwner
        );
    }

    // --------------------------------------------------
    // BUYER ACCEPTANCE
    // --------------------------------------------------

    function acceptOwnershipTransfer(
        uint256 transferId
    )
        external
    {
        OwnershipTransfer storage transfer =
            ownershipTransfers[transferId];

        if (transfer.id == 0) {
            revert TransferNotFound();
        }

        if (transfer.status != TransferStatus.Pending) {
            revert TransferNotPending();
        }

        if (msg.sender != transfer.proposedNewOwner) {
            revert NotProposedBuyer();
        }

        if (!hasRole(OWNER_ROLE, msg.sender)) {
            revert BuyerNotRegistered();
        }

        if (transfer.buyerAccepted) {
            revert BuyerAlreadyAccepted();
        }

        transfer.buyerAccepted = true;
        transfer.acceptedAt = block.timestamp;

        emit OwnershipTransferAccepted(
            transferId,
            transfer.animalId,
            msg.sender
        );
    }

    // --------------------------------------------------
    // OWNERSHIP TRANSFER APPROVAL
    // --------------------------------------------------

    function approveOwnershipTransfer(
        uint256 transferId
    )
        external
        onlyRole(OFFICER_ROLE)
    {
        OwnershipTransfer storage transfer =
            ownershipTransfers[transferId];

        if (transfer.id == 0) {
            revert TransferNotFound();
        }

        if (transfer.status != TransferStatus.Pending) {
            revert TransferNotPending();
        }

        if (!transfer.buyerAccepted) {
            revert BuyerHasNotAccepted();
        }

        Animal storage animal = animals[transfer.animalId];

        if (animal.status != AnimalStatus.Active) {
            revert AnimalNotActive();
        }

        if (animal.currentOwner != transfer.previousOwner) {
            revert NotAnimalOwner();
        }

        if (hasPendingMovement[transfer.animalId]) {
            revert PendingMovementPreventsTransfer();
        }

        animal.currentOwner = transfer.proposedNewOwner;

        transfer.status = TransferStatus.Approved;
        transfer.reviewedBy = msg.sender;
        transfer.reviewedAt = block.timestamp;

        hasPendingTransfer[transfer.animalId] = false;

        ownershipHistory[transfer.animalId].push(
            OwnershipRecord({
                transferId: transferId,
                previousOwner: transfer.previousOwner,
                newOwner: transfer.proposedNewOwner,
                transferredAt: block.timestamp
            })
        );

        emit OwnershipTransferApproved(
            transferId,
            transfer.animalId,
            transfer.proposedNewOwner,
            msg.sender
        );
    }

    // --------------------------------------------------
    // OWNERSHIP TRANSFER REJECTION
    // --------------------------------------------------

    function rejectOwnershipTransfer(
        uint256 transferId
    )
        external
        onlyRole(OFFICER_ROLE)
    {
        OwnershipTransfer storage transfer =
            ownershipTransfers[transferId];

        if (transfer.id == 0) {
            revert TransferNotFound();
        }

        if (transfer.status != TransferStatus.Pending) {
            revert TransferNotPending();
        }

        transfer.status = TransferStatus.Rejected;
        transfer.reviewedBy = msg.sender;
        transfer.reviewedAt = block.timestamp;

        hasPendingTransfer[transfer.animalId] = false;

        emit OwnershipTransferRejected(
            transferId,
            transfer.animalId,
            msg.sender
        );
    }

    // --------------------------------------------------
    // OWNERSHIP TRANSFER RETRIEVAL
    // --------------------------------------------------

    function getOwnershipTransfer(
        uint256 transferId
    )
        external
        view
        returns (OwnershipTransfer memory)
    {
        if (ownershipTransfers[transferId].id == 0) {
            revert TransferNotFound();
        }

        return ownershipTransfers[transferId];
    }

    function getOwnershipTransferHistory(
        uint256 animalId
    )
        external
        view
        returns (uint256[] memory)
    {
        if (animals[animalId].id == 0) {
            revert AnimalNotFound();
        }

        return animalTransfers[animalId];
    }

    function getOwnershipHistory(
        uint256 animalId
    )
        external
        view
        returns (OwnershipRecord[] memory)
    {
        if (animals[animalId].id == 0) {
            revert AnimalNotFound();
        }

        return ownershipHistory[animalId];
    }
}
