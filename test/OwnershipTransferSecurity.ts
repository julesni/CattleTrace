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

async function registerBuyer(
  contract: Awaited<ReturnType<typeof viem.deployContract>>,
  buyer: Awaited<ReturnType<typeof viem.getWalletClients>>[number],
) {
  await contract.write.registerAsOwner([], {
    account: buyer.account,
  });
}

async function completeTransfer(
  contract: Awaited<ReturnType<typeof viem.deployContract>>,
  officer: Awaited<ReturnType<typeof viem.getWalletClients>>[number],
  buyer: Awaited<ReturnType<typeof viem.getWalletClients>>[number],
) {
  await registerBuyer(contract, buyer);

  await contract.write.acceptOwnershipTransfer([1n], {
    account: buyer.account,
  });

  await contract.write.approveOwnershipTransfer([1n], {
    account: officer.account,
  });
}

describe("CattleTrace - Ownership Transfer Security", () => {
  it("rejects removing the zero address as an officer", async () => {
    const { admin, contract } = await setup();

    await assert.rejects(
      contract.write.removeOfficer(
        ["0x0000000000000000000000000000000000000000"],
        { account: admin.account },
      ),
    );
  });

  it("rejects updating the status of a nonexistent animal", async () => {
    const { officer, contract } = await setup();

    await assert.rejects(
      contract.write.updateAnimalStatus([999n, 1], {
        account: officer.account,
      }),
    );
  });

  it("rejects approval of a nonexistent movement", async () => {
    const { officer, contract } = await setup();

    await assert.rejects(
      contract.write.approveMovement([999n], {
        account: officer.account,
      }),
    );
  });

  it("rejects rejection of a nonexistent movement", async () => {
    const { officer, contract } = await setup();

    await assert.rejects(
      contract.write.rejectMovement([999n], {
        account: officer.account,
      }),
    );
  });

  it("rejects movement history retrieval for a nonexistent animal", async () => {
    const { contract } = await setup();

    await assert.rejects(
      contract.read.getMovementHistory([999n]),
    );
  });

  it("rejects acceptance after an ownership transfer has been rejected", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await contract.write.rejectOwnershipTransfer([1n], {
      account: officer.account,
    });

    await registerBuyer(contract, buyer);

    await assert.rejects(
      contract.write.acceptOwnershipTransfer([1n], {
        account: buyer.account,
      }),
    );
  });

  it("rejects acceptance after an ownership transfer has been approved", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await completeTransfer(contract, officer, buyer);

    await assert.rejects(
      contract.write.acceptOwnershipTransfer([1n], {
        account: buyer.account,
      }),
    );
  });

  it("rejects approval of a nonexistent ownership transfer", async () => {
    const { officer, contract } = await setup();

    await assert.rejects(
      contract.write.approveOwnershipTransfer([999n], {
        account: officer.account,
      }),
    );
  });

  it("rejects rejection of a nonexistent ownership transfer", async () => {
    const { officer, contract } = await setup();

    await assert.rejects(
      contract.write.rejectOwnershipTransfer([999n], {
        account: officer.account,
      }),
    );
  });

  it("rejects a second rejection of an already rejected transfer", async () => {
    const { owner, buyer, officer, contract } = await setup();

    await initiateTransfer(contract, owner, buyer);

    await contract.write.rejectOwnershipTransfer([1n], {
      account: officer.account,
    });

    await assert.rejects(
      contract.write.rejectOwnershipTransfer([1n], {
        account: officer.account,
      }),
    );
  });

  it("rejects retrieval of a nonexistent ownership transfer", async () => {
    const { contract } = await setup();

    await assert.rejects(
      contract.read.getOwnershipTransfer([999n]),
    );
  });

  it("rejects ownership transfer history retrieval for a nonexistent animal", async () => {
    const { contract } = await setup();

    await assert.rejects(
      contract.read.getOwnershipTransferHistory([999n]),
    );
  });

  it("rejects ownership history retrieval for a nonexistent animal", async () => {
    const { contract } = await setup();

    await assert.rejects(
      contract.read.getOwnershipHistory([999n]),
    );
  });
});