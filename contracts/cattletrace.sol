// SPDX-License-Identifier: MIT
pragma solidity ^0.8.39;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title CattleTrace
 * @dev Livestock registration, movement and ownership tracking.
 *
 * This initial version implements:
 * - Administrator and officer access control
 * - Animal registration
 * - Animal record retrieval
 * - Animal status management
 *
 * Movement tracking and ownership transfers will be added
 * in subsequent development stages.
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

    // --------------------------------------------------
    // STATE VARIABLES
    // --------------------------------------------------

    uint256 private nextAnimalId = 1;

    mapping(uint256 => Animal) private animals;

    // Hashed ear-tag IDs prevent duplicate registration.
    mapping(bytes32 => bool) private registeredTags;

    // --------------------------------------------------
    // EVENTS
    // --------------------------------------------------

    event OfficerAdded(address indexed officer);
    event OfficerRemoved(address indexed officer);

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

    // --------------------------------------------------
    // CUSTOM ERRORS
    // --------------------------------------------------

    error InvalidAddress();
    error InvalidTagId();
    error InvalidAnimalDetails();
    error AnimalAlreadyRegistered();
    error AnimalNotFound();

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

        animals[animalId].status = newStatus;

        emit AnimalStatusUpdated(
            animalId,
            newStatus,
            msg.sender
        );
    }
}