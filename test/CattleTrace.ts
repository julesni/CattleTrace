import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { network } from "hardhat";

const { viem } = await network.create();
const ZERO = "0x0000000000000000000000000000000000000000";

async function setup() {
  const [admin, officer, owner, outsider, other] = await viem.getWalletClients();
  const contract = await viem.deployContract("CattleTrace");
  await contract.write.addOfficer([officer.account.address]);
  return { admin, officer, owner, outsider, other, contract };
}

async function register(contract: any, officer: any, owner: any, tag = "RW-CT-0001") {
  return contract.write.registerAnimal(
    [tag, "Ankole", "Female", 1704067200n, owner.account.address, "Kicukiro"],
    { account: officer.account }
  );
}

describe("CattleTrace - Foundation", () => {
  it("assigns admin role to deployer", async () => {
    const [admin] = await viem.getWalletClients();
    const c = await viem.deployContract("CattleTrace");
    const role = await c.read.DEFAULT_ADMIN_ROLE();
    assert.equal(await c.read.hasRole([role, admin.account.address]), true);
  });

  it("allows admin to add an officer", async () => {
    const [, officer] = await viem.getWalletClients();
    const c = await viem.deployContract("CattleTrace");
    await c.write.addOfficer([officer.account.address]);
    assert.equal(await c.read.hasRole([await c.read.OFFICER_ROLE(), officer.account.address]), true);
  });

  it("allows admin to remove an officer", async () => {
    const { officer, contract: c } = await setup();
    await c.write.removeOfficer([officer.account.address]);
    assert.equal(await c.read.hasRole([await c.read.OFFICER_ROLE(), officer.account.address]), false);
  });

  it("rejects non-admin adding an officer", async () => {
    const { outsider, other, contract: c } = await setup();
    await assert.rejects(c.write.addOfficer([other.account.address], { account: outsider.account }));
  });

  it("rejects non-admin removing an officer", async () => {
    const { officer, outsider, contract: c } = await setup();
    await assert.rejects(c.write.removeOfficer([officer.account.address], { account: outsider.account }));
  });

  it("rejects zero address as officer", async () => {
    const c = await viem.deployContract("CattleTrace");
    await assert.rejects(c.write.addOfficer([ZERO]));
  });

  it("allows officer to register and retrieve animal", async () => {
    const { officer, owner, contract: c } = await setup();
    await register(c, officer, owner);
    const a = await c.read.getAnimal([1n]);
    assert.equal(a.tagId, "RW-CT-0001");
    assert.equal(a.breed, "Ankole");
    assert.equal(a.sex, "Female");
    assert.equal(a.currentOwner.toLowerCase(), owner.account.address.toLowerCase());
    assert.equal(a.recordedLocation, "Kicukiro");
    assert.equal(a.status, 0);
  });

  it("rejects registration by non-officer", async () => {
    const { outsider, owner, contract: c } = await setup();
    await assert.rejects(c.write.registerAnimal(
      ["RW-CT-X", "Ankole", "Female", 1704067200n, owner.account.address, "Kicukiro"],
      { account: outsider.account }
    ));
  });

  it("rejects duplicate ear-tag", async () => {
    const { officer, owner, contract: c } = await setup();
    await register(c, officer, owner);
    await assert.rejects(register(c, officer, owner));
  });

  it("rejects empty ear-tag", async () => {
    const { officer, owner, contract: c } = await setup();
    await assert.rejects(c.write.registerAnimal(["", "Ankole", "Female", 1704067200n, owner.account.address, "Kicukiro"], { account: officer.account }));
  });

  it("rejects zero initial owner", async () => {
    const { officer, contract: c } = await setup();
    await assert.rejects(c.write.registerAnimal(["RW-CT-X", "Ankole", "Female", 1704067200n, ZERO, "Kicukiro"], { account: officer.account }));
  });

  it("rejects empty breed, sex and location", async () => {
    const { officer, owner, contract: c } = await setup();
    const records = [
      ["RW-CT-A", "", "Female", 1704067200n, owner.account.address, "Kicukiro"],
      ["RW-CT-B", "Ankole", "", 1704067200n, owner.account.address, "Kicukiro"],
      ["RW-CT-C", "Ankole", "Female", 1704067200n, owner.account.address, ""]
    ] as const;
    for (const r of records) await assert.rejects(c.write.registerAnimal([...r], { account: officer.account }));
  });

  it("rejects retrieval of nonexistent animal", async () => {
    const c = await viem.deployContract("CattleTrace");
    await assert.rejects(c.read.getAnimal([999n]));
  });

  it("rejects status update by non-officer", async () => {
    const { officer, owner, outsider, contract: c } = await setup();
    await register(c, officer, owner);
    await assert.rejects(c.write.updateAnimalStatus([1n, 1], { account: outsider.account }));
  });

  it("allows officer to update animal status", async () => {
    const { officer, owner, contract: c } = await setup();
    await register(c, officer, owner);
    await c.write.updateAnimalStatus([1n, 1], { account: officer.account });
    assert.equal((await c.read.getAnimal([1n])).status, 1);
  });
});
