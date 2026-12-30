import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

const { viem } = await network.create();

async function setup() {
  const [admin, officer, owner, outsider, buyer] =
    await viem.getWalletClients();

  const contract = await viem.deployContract("CattleTrace");

  await contract.write.addOfficer([officer.account.address]);

  await contract.write.registerAnimal(
    [
      "RW-CT-0001",
      "Ankole",
      "Female",
      1704067200n,
      owner.account.address,
      "Kicukiro",
    ],
    { account: officer.account }
  );

  return { admin, officer, owner, outsider, buyer, contract };
}

async function requestMovement(
  contract: any,
  owner: any,
  destination = "Nyagatare",
  reason = 0,
  ownershipTransferRequired = false
) {
  return contract.write.requestMovement(
    [1n, destination, reason, ownershipTransferRequired],
    { account: owner.account }
  );
}

describe("CattleTrace - Movement Tracking", () => {
  it("allows the current owner to request movement", async () => {
    const { owner, contract } = await setup();

    await requestMovement(contract, owner);

    const movement = await contract.read.getMovement([1n]);

    assert.equal(movement.animalId, 1n);
    assert.equal(movement.fromLocation, "Kicukiro");
    assert.equal(movement.toLocation, "Nyagatare");
    assert.equal(movement.reason, 0);
    assert.equal(movement.status, 0);
    assert.equal(movement.ownershipTransferRequired, false);
  });

  it("rejects movement requests from non-owners", async () => {
    const { outsider, contract } = await setup();

    await assert.rejects(
      requestMovement(contract, outsider)
    );
  });

  it("rejects movement for a nonexistent animal", async () => {
    const { owner, contract } = await setup();

    await assert.rejects(
      contract.write.requestMovement(
        [999n, "Nyagatare", 0, false],
        { account: owner.account }
      )
    );
  });

  it("rejects an empty destination", async () => {
    const { owner, contract } = await setup();

    await assert.rejects(
      requestMovement(contract, owner, "")
    );
  });

  it("rejects movement to the current location", async () => {
    const { owner, contract } = await setup();

    await assert.rejects(
      requestMovement(contract, owner, "Kicukiro")
    );
  });

  it("rejects movement of an inactive animal", async () => {
    const { officer, owner, contract } = await setup();

    await contract.write.updateAnimalStatus(
      [1n, 1],
      { account: officer.account }
    );

    await assert.rejects(
      requestMovement(contract, owner)
    );
  });

  it("rejects a second pending movement request", async () => {
    const { owner, contract } = await setup();

    await requestMovement(contract, owner);

    await assert.rejects(
      requestMovement(contract, owner, "Musanze")
    );
  });

  it("allows an officer to approve movement and update location", async () => {
    const { officer, owner, contract } = await setup();

    await requestMovement(contract, owner);

    await contract.write.approveMovement(
      [1n],
      { account: officer.account }
    );

    const animal = await contract.read.getAnimal([1n]);
    const movement = await contract.read.getMovement([1n]);

    assert.equal(animal.recordedLocation, "Nyagatare");
    assert.equal(movement.status, 1);
    assert.equal(
      movement.reviewedBy.toLowerCase(),
      officer.account.address.toLowerCase()
    );
  });

  it("does not change ownership when movement is approved", async () => {
    const { officer, owner, buyer, contract } = await setup();

    await requestMovement(
      contract,
      owner,
      "Nyagatare",
      4,
      true
    );

    await contract.write.approveMovement(
      [1n],
      { account: officer.account }
    );

    const animal = await contract.read.getAnimal([1n]);

    assert.equal(
      animal.currentOwner.toLowerCase(),
      owner.account.address.toLowerCase()
    );

    assert.notEqual(
      animal.currentOwner.toLowerCase(),
      buyer.account.address.toLowerCase()
    );
  });

  it("allows an officer to reject movement without changing location", async () => {
    const { officer, owner, contract } = await setup();

    await requestMovement(contract, owner);

    await contract.write.rejectMovement(
      [1n],
      { account: officer.account }
    );

    const animal = await contract.read.getAnimal([1n]);
    const movement = await contract.read.getMovement([1n]);

    assert.equal(animal.recordedLocation, "Kicukiro");
    assert.equal(movement.status, 2);
  });

  it("rejects approval by a non-officer", async () => {
    const { owner, outsider, contract } = await setup();

    await requestMovement(contract, owner);

    await assert.rejects(
      contract.write.approveMovement(
        [1n],
        { account: outsider.account }
      )
    );
  });

  it("rejects rejection by a non-officer", async () => {
    const { owner, outsider, contract } = await setup();

    await requestMovement(contract, owner);

    await assert.rejects(
      contract.write.rejectMovement(
        [1n],
        { account: outsider.account }
      )
    );
  });

  it("rejects processing a movement that is already approved", async () => {
    const { officer, owner, contract } = await setup();

    await requestMovement(contract, owner);

    await contract.write.approveMovement(
      [1n],
      { account: officer.account }
    );

    await assert.rejects(
      contract.write.approveMovement(
        [1n],
        { account: officer.account }
      )
    );
  });

  it("rejects processing a movement that is already rejected", async () => {
    const { officer, owner, contract } = await setup();

    await requestMovement(contract, owner);

    await contract.write.rejectMovement(
      [1n],
      { account: officer.account }
    );

    await assert.rejects(
      contract.write.rejectMovement(
        [1n],
        { account: officer.account }
      )
    );
  });

  it("returns the movement history for an animal", async () => {
    const { officer, owner, contract } = await setup();

    await requestMovement(contract, owner);

    await contract.write.approveMovement(
      [1n],
      { account: officer.account }
    );

    await requestMovement(contract, owner, "Musanze");

    const history = await contract.read.getMovementHistory([1n]);

    assert.deepEqual(history, [1n, 2n]);
  });

  it("rejects retrieval of a nonexistent movement", async () => {
    const { contract } = await setup();

    await assert.rejects(
      contract.read.getMovement([999n])
    );
  });

  it("allows another movement request after the previous one is rejected", async () => {
    const { officer, owner, contract } = await setup();

    await requestMovement(contract, owner);

    await contract.write.rejectMovement(
      [1n],
      { account: officer.account }
    );

    await requestMovement(contract, owner, "Musanze");

    const movement = await contract.read.getMovement([2n]);

    assert.equal(movement.toLocation, "Musanze");
    assert.equal(movement.status, 0);
  });

  it("prevents deactivation while a movement request is pending", async () => {
    const { officer, owner, contract } = await setup();

    await requestMovement(contract, owner);

    await assert.rejects(
      contract.write.updateAnimalStatus(
        [1n, 1],
        { account: officer.account }
      )
    );

    const animal = await contract.read.getAnimal([1n]);

    assert.equal(animal.status, 0);
  });
});
