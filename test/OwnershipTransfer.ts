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
      "CT-001",
      "Ankole",
      "Female",
      1704067200n,
      owner.account.address,
      "Kicukiro",
    ],
    { account: officer.account },
  );

  return { admin, officer, owner, outsider, buyer, contract };
}

async function registerBuyer(
  contract: Awaited<ReturnType<typeof viem.deployContract>>,
  buyer: Awaited<ReturnType<typeof viem.getWalletClients>>[number],
) {
  await contract.write.registerAsOwner([], {
    account: buyer.account,
  });
}

async function initiateTransfer(
  contract: Awaited<ReturnType<typeof viem.deployContract>>,
  owner: Awaited<ReturnType<typeof viem.getWalletClients>>[number],
  buyer: Awaited<ReturnType<typeof viem.getWalletClients>>[number],
) {
  await contract.write.initiateOwnershipTransfer(
    [1n, buyer.account.address],
    { account: owner.account },
  );
}

describe("CattleTrace - Ownership Transfer", () => {
  it("allows a new user to register as an owner", async () => {
    const { buyer, contract } = await setup();

    await registerBuyer(contract, buyer);

    const ownerRole = await contract.read.OWNER_ROLE();

    const isRegistered = await contract.read.hasRole([
      ownerRole,
      buyer.account.address,
    ]);

    assert.equal(isRegistered, true);
  });

  it("rejects duplicate owner registration", async () => {
    const { buyer, contract } = await setup();

    await registerBuyer(contract, buyer);

    await assert.rejects(
      contract.write.registerAsOwner([], {
        account: buyer.account,
      }),
    );
  });

  it("allows the current owner to initiate a transfer to an unregistered buyer", async () => {
    const { owner, buyer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    const transfer = await contract.read.getOwnershipTransfer([1n]);

    assert.equal(transfer.id, 1n);
    assert.equal(transfer.animalId, 1n);
    assert.equal(
      transfer.previousOwner.toLowerCase(),
      owner.account.address.toLowerCase(),
    );
    assert.equal(
      transfer.proposedNewOwner.toLowerCase(),
      buyer.account.address.toLowerCase(),
    );
    assert.equal(transfer.buyerAccepted, false);
    assert.equal(transfer.status, 0);
  });

  it("rejects a transfer initiated by someone who is not the current owner", async () => {
    const { outsider, buyer, contract } = await setup();

    await assert.rejects(
      initiateTransfer(contract, outsider, buyer),
    );
  });

  it("rejects a transfer for a non-existent animal", async () => {
    const { owner, buyer, contract } = await setup();

    await assert.rejects(
      contract.write.initiateOwnershipTransfer(
        [999n, buyer.account.address],
        { account: owner.account },
      ),
    );
  });

  it("rejects a transfer to the zero address", async () => {
    const { owner, contract } = await setup();

    await assert.rejects(
      contract.write.initiateOwnershipTransfer(
        [1n, "0x0000000000000000000000000000000000000000"],
        { account: owner.account },
      ),
    );
  });

  it("rejects a transfer to the current owner", async () => {
    const { owner, contract } = await setup();

    await assert.rejects(
      contract.write.initiateOwnershipTransfer(
        [1n, owner.account.address],
        { account: owner.account },
      ),
    );
  });

  it("rejects a transfer for an inactive animal", async () => {
    const { officer, owner, buyer, contract } = await setup();

    await contract.write.updateAnimalStatus([1n, 1], {
      account: officer.account,
    });

    await assert.rejects(
      initiateTransfer(contract, owner, buyer),
    );
  });

  it("prevents ownership transfer while a movement is pending", async () => {
    const { owner, buyer, contract } = await setup();

    await contract.write.requestMovement(
      [1n, "Huye", 0, false],
      { account: owner.account },
    );

    await assert.rejects(
      initiateTransfer(contract, owner, buyer),
    );
  });

  it("rejects a second pending ownership transfer for the same animal", async () => {
    const { owner, buyer, outsider, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await assert.rejects(
      initiateTransfer(contract, owner, outsider),
    );
  });

  it("rejects acceptance by someone other than the proposed buyer", async () => {
    const { owner, buyer, outsider, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await assert.rejects(
      contract.write.acceptOwnershipTransfer([1n], {
        account: outsider.account,
      }),
    );
  });

  it("rejects acceptance by an unregistered buyer", async () => {
    const { owner, buyer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await assert.rejects(
      contract.write.acceptOwnershipTransfer([1n], {
        account: buyer.account,
      }),
    );
  });

  it("allows the registered proposed buyer to accept a transfer", async () => {
    const { owner, buyer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);
    await registerBuyer(contract, buyer);

    await contract.write.acceptOwnershipTransfer([1n], {
      account: buyer.account,
    });

    const transfer = await contract.read.getOwnershipTransfer([1n]);

    assert.equal(transfer.buyerAccepted, true);
    assert.ok(transfer.acceptedAt > 0n);
  });

  it("rejects acceptance when the buyer has already accepted", async () => {
    const { owner, buyer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);
    await registerBuyer(contract, buyer);

    await contract.write.acceptOwnershipTransfer([1n], {
      account: buyer.account,
    });

    await assert.rejects(
      contract.write.acceptOwnershipTransfer([1n], {
        account: buyer.account,
      }),
    );
  });

  it("rejects acceptance for a non-existent transfer", async () => {
    const { buyer, contract } = await setup();

    await registerBuyer(contract, buyer);

    await assert.rejects(
      contract.write.acceptOwnershipTransfer([999n], {
        account: buyer.account,
      }),
    );
  });

  it("prevents an officer from approving before buyer acceptance", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await assert.rejects(
      contract.write.approveOwnershipTransfer([1n], {
        account: officer.account,
      }),
    );
  });

  it("prevents a non-officer from approving an ownership transfer", async () => {
    const { owner, buyer, outsider, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);
    await registerBuyer(contract, buyer);

    await contract.write.acceptOwnershipTransfer([1n], {
      account: buyer.account,
    });

    await assert.rejects(
      contract.write.approveOwnershipTransfer([1n], {
        account: outsider.account,
      }),
    );
  });

  it("allows an officer to approve after buyer acceptance", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);
    await registerBuyer(contract, buyer);

    await contract.write.acceptOwnershipTransfer([1n], {
      account: buyer.account,
    });

    await contract.write.approveOwnershipTransfer([1n], {
      account: officer.account,
    });

    const animal = await contract.read.getAnimal([1n]);

    assert.equal(
      animal.currentOwner.toLowerCase(),
      buyer.account.address.toLowerCase(),
    );
  });

  it("records the approved transfer and reviewing officer", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);
    await registerBuyer(contract, buyer);

    await contract.write.acceptOwnershipTransfer([1n], {
      account: buyer.account,
    });

    await contract.write.approveOwnershipTransfer([1n], {
      account: officer.account,
    });

    const transfer = await contract.read.getOwnershipTransfer([1n]);

    assert.equal(transfer.status, 1);
    assert.equal(transfer.buyerAccepted, true);
    assert.equal(
      transfer.reviewedBy.toLowerCase(),
      officer.account.address.toLowerCase(),
    );
    assert.ok(transfer.reviewedAt > 0n);
  });

  it("records the initial owner and new owner in ownership history", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);
    await registerBuyer(contract, buyer);

    await contract.write.acceptOwnershipTransfer([1n], {
      account: buyer.account,
    });

    await contract.write.approveOwnershipTransfer([1n], {
      account: officer.account,
    });

    const history = await contract.read.getOwnershipHistory([1n]);

    assert.equal(history.length, 2);

    assert.equal(history[0].transferId, 0n);
    assert.equal(
      history[0].newOwner.toLowerCase(),
      owner.account.address.toLowerCase(),
    );

    assert.equal(history[1].transferId, 1n);
    assert.equal(
      history[1].previousOwner.toLowerCase(),
      owner.account.address.toLowerCase(),
    );
    assert.equal(
      history[1].newOwner.toLowerCase(),
      buyer.account.address.toLowerCase(),
    );
  });

  it("allows an officer to reject a pending transfer", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await contract.write.rejectOwnershipTransfer([1n], {
      account: officer.account,
    });

    const transfer = await contract.read.getOwnershipTransfer([1n]);

    assert.equal(transfer.status, 2);
    assert.equal(
      transfer.reviewedBy.toLowerCase(),
      officer.account.address.toLowerCase(),
    );
  });

  it("does not change ownership when a transfer is rejected", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await contract.write.rejectOwnershipTransfer([1n], {
      account: officer.account,
    });

    const animal = await contract.read.getAnimal([1n]);

    assert.equal(
      animal.currentOwner.toLowerCase(),
      owner.account.address.toLowerCase(),
    );
  });

  it("prevents a non-officer from rejecting a transfer", async () => {
    const { owner, buyer, outsider, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await assert.rejects(
      contract.write.rejectOwnershipTransfer([1n], {
        account: outsider.account,
      }),
    );
  });

  it("prevents an approved transfer from being processed again", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);
    await registerBuyer(contract, buyer);

    await contract.write.acceptOwnershipTransfer([1n], {
      account: buyer.account,
    });

    await contract.write.approveOwnershipTransfer([1n], {
      account: officer.account,
    });

    await assert.rejects(
      contract.write.approveOwnershipTransfer([1n], {
        account: officer.account,
      }),
    );
  });

  it("prevents a rejected transfer from being processed again", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await contract.write.rejectOwnershipTransfer([1n], {
      account: officer.account,
    });

    await assert.rejects(
      contract.write.approveOwnershipTransfer([1n], {
        account: officer.account,
      }),
    );
  });

  it("prevents new movement requests while an ownership transfer is pending", async () => {
    const { owner, buyer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await assert.rejects(
      contract.write.requestMovement(
        [1n, "Huye", 0, false],
        { account: owner.account },
      ),
    );
  });

  it("prevents animal deactivation while an ownership transfer is pending", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await assert.rejects(
      contract.write.updateAnimalStatus([1n, 1], {
        account: officer.account,
      }),
    );
  });

  it("allows a new transfer after the previous transfer is rejected", async () => {
    const { owner, buyer, outsider, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await contract.write.rejectOwnershipTransfer([1n], {
      account: officer.account,
    });

    await initiateTransfer(contract, owner, outsider);

    const transfer = await contract.read.getOwnershipTransfer([2n]);

    assert.equal(transfer.id, 2n);
    assert.equal(transfer.status, 0);
    assert.equal(
      transfer.proposedNewOwner.toLowerCase(),
      outsider.account.address.toLowerCase(),
    );
  });

  it("prevents the previous owner from initiating movement after ownership changes", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);
    await registerBuyer(contract, buyer);

    await contract.write.acceptOwnershipTransfer([1n], {
      account: buyer.account,
    });

    await contract.write.approveOwnershipTransfer([1n], {
      account: officer.account,
    });

    await assert.rejects(
      contract.write.requestMovement(
        [1n, "Huye", 0, false],
        { account: owner.account },
      ),
    );
  });

  it("allows the new owner to initiate movement after ownership changes", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);
    await registerBuyer(contract, buyer);

    await contract.write.acceptOwnershipTransfer([1n], {
      account: buyer.account,
    });

    await contract.write.approveOwnershipTransfer([1n], {
      account: officer.account,
    });

    await contract.write.requestMovement(
      [1n, "Huye", 0, false],
      { account: buyer.account },
    );

    const movement = await contract.read.getMovement([1n]);

    assert.equal(movement.id, 1n);
    assert.equal(movement.status, 0);
  });

  it("returns the ownership transfer history IDs for an animal", async () => {
    const { owner, buyer, outsider, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);
    await registerBuyer(contract, buyer);

    await contract.write.acceptOwnershipTransfer([1n], {
      account: buyer.account,
    });

    await contract.write.approveOwnershipTransfer([1n], {
      account: officer.account,
    });

    await initiateTransfer(contract, buyer, outsider);

    const history = await contract.read.getOwnershipTransferHistory([1n]);

    assert.equal(history.length, 2);
    assert.equal(history[0], 1n);
    assert.equal(history[1], 2n);
  });
});