import {
	and,
	eq,
	gte,
	inArray,
	sql,
	TransactionRollbackError,
} from "drizzle-orm";
import {
	BERRIES,
	type Berry,
	BerryKey,
	EXPANSION_COST,
	FARM_UPGRADES,
	FarmUpgradeKey,
} from "~commands/farm/farm";
import db from "~database";
import { farmBerries, farmPlots, farmUpgrades } from "~database/schema";
import { addBalance, removeBalance } from "./currency";

// ----- PLOTS -----
// called on first plot-based operation
const _initPlots = (userId: string) => {
	const plots = db
		.insert(farmPlots)
		.values(
			[1, 2, 3].map((n) => {
				return { userId: userId, plotNum: n };
			}),
		)
		.onConflictDoNothing()
		.returning()
		.all();
	return plots;
};

export const getPlots = (userId: string) => {
	const plots = db
		.select()
		.from(farmPlots)
		.where(eq(farmPlots.userId, userId))
		.orderBy(farmPlots.plotNum)
		.all();

	if (!plots.length) return _initPlots(userId);
	return plots;
};

const _addPlot = (userId: string, ownedPlots: number) => {
	const plots = db
		.insert(farmPlots)
		.values({ userId: userId, plotNum: ownedPlots + 1 })
		.onConflictDoNothing()
		.returning()
		.all();
	return plots;
};

export const buyPlot = (userId: string) => {
	const ownedPlots = getPlots(userId).length;
	if (!ownedPlots) return;

	const cost = EXPANSION_COST(ownedPlots);

	return db.transaction(() => {
		const balance = removeBalance(userId, cost);
		if (balance !== null) _addPlot(userId, ownedPlots);
		return balance;
	});
};

export const waterPlots = (userId: string) => {
	const now = Date.now();
	const watering_time =
		1e3 * 60 * (10 + getUpgradeLevel(userId, FarmUpgradeKey.WATERING_CAN) * 5);
	getPlots(userId);

	return db
		.update(farmPlots)
		.set({
			// bank growth from the previous watering (only for plots with a berry)
			growthTime: sql`coalesce(${farmPlots.growthTime}, 0) + case
				when ${farmPlots.berry} is not null then coalesce(
					max(0, min(${farmPlots.wateredUntil}, ${now}) - max(${farmPlots.wateredAt}, ${farmPlots.plantedAt})),
					0)
				else 0 end`,
			wateredAt: new Date(now),
			wateredUntil: new Date(now + watering_time),
		})
		.where(eq(farmPlots.userId, userId))
		.returning()
		.all();
};

// ----- BERRIES / SEEDS -----
// called when any berry rows are missing
const _initBerries = (userId: string) => {
	const plots = db
		.insert(farmBerries)
		.values(
			Object.values(BerryKey).map((b) => {
				return { userId: userId, berryId: b, berries: 0, seeds: 0 };
			}),
		)
		.onConflictDoNothing()
		.returning()
		.all();
	return plots;
};

const _getInventory = (userId: string) => {
	const inventory = db
		.select()
		.from(farmBerries)
		.where(eq(farmBerries.userId, userId))
		.all();
	const owned = new Set(inventory.map((inventory) => inventory.berryId));
	if (!Object.values(BerryKey).every((b) => owned.has(b))) {
		return [...inventory, ..._initBerries(userId)];
	} else return inventory;
};

export const getInventory = (userId: string) => {
	console.log("updated inv rows from assistant:");
	console.log(_handleAssistants(userId));
	return _getInventory(userId);
};

const _addSeeds = (userId: string, berry: BerryKey, amount: number) => {
	const assistants = getUpgradeLevel(userId, FarmUpgradeKey.GUBBY_ASSISTANTS);
	if (assistants) _handleAssistants(userId);

	const seeds = db
		.insert(farmBerries)
		.values({ userId: userId, berryId: berry, berries: 0, seeds: amount })
		.onConflictDoUpdate({
			target: [farmBerries.userId, farmBerries.berryId],
			set: { seeds: sql`${farmBerries.seeds} + ${amount}` },
		})
		.returning()
		.all();
	if (!assistants) return seeds;

	_handleAssistants(userId, berry);
	return _getInventory(userId).filter((row) => row.berryId === berry);
};

const _removeSeeds = (userId: string, berry: BerryKey, amount: number) => {
	const [invRow] = db
		.update(farmBerries)
		.set({ seeds: sql`${farmBerries.seeds} - ${amount}` })
		.where(
			and(
				eq(farmBerries.userId, userId),
				eq(farmBerries.berryId, berry),
				gte(farmBerries.seeds, amount),
			),
		)
		.returning()
		.all();
	return invRow?.seeds ?? null;
};

export const buySeeds = (userId: string, berry: Berry, amount: number) => {
	return db.transaction(() => {
		const balance = removeBalance(userId, berry.seedCost * amount);
		if (balance !== null) _addSeeds(userId, berry.name, amount);
		return balance;
	});
};

const _addBerries = (userId: string, berry: BerryKey, amount: number) => {
	return db
		.insert(farmBerries)
		.values({ userId: userId, berryId: berry, berries: amount, seeds: 0 })
		.onConflictDoUpdate({
			target: [farmBerries.userId, farmBerries.berryId],
			set: { berries: sql`${farmBerries.berries} + ${amount}` },
		})
		.returning()
		.all();
};

const _removeBerries = (userId: string, berry: BerryKey, amount: number) => {
	const [invRow] = db
		.update(farmBerries)
		.set({ berries: sql`${farmBerries.berries} - ${amount}` })
		.where(
			and(
				eq(farmBerries.userId, userId),
				eq(farmBerries.berryId, berry),
				gte(farmBerries.berries, amount),
			),
		)
		.returning()
		.all();
	return invRow?.berries ?? null;
};

const _setPlotBerries = (userId: string, plots: number[], berry: Berry) => {
	const now = Date.now(); // atomic
	if (!plots.length) return [];
	return db
		.update(farmPlots)
		.set({ berry: berry.name, plantedAt: new Date(now), growthTime: 0 })
		.where(and(eq(farmPlots.userId, userId), inArray(farmPlots.plotNum, plots)))
		.returning()
		.all();
};

// isolate logic so it can be called w/o nested transaction in harvestBerries
const _plantBerries = (userId: string, plots: number[], berry: Berry) => {
	const ownedPlots = new Set(getPlots(userId).map((p) => p.plotNum));
	if (!plots.every((p) => ownedPlots.has(p))) return null;

	const seeds = _removeSeeds(userId, berry.name, plots.length);
	if (seeds !== null) _setPlotBerries(userId, plots, berry);
	return seeds;
};

export const plantBerries = (
	userId: string,
	plotNum: number | number[],
	berry: Berry,
) => {
	const plots = [plotNum].flat();
	const amount = plots.length;
	if (!amount) return null;
	getPlots(userId);

	return db.transaction(() => _plantBerries(userId, plots, berry));
};

const _getHarvestablePlants = (userId: string) => {
	const now = Date.now();
	const growthFactor = growthRate(userId);

	return getPlots(userId).flatMap((plot) => {
		const berry = BERRIES[plot.berry as BerryKey];
		if (!berry || !plot.plantedAt) return [];
		const live = Math.max(
			0,
			Math.min(+(plot.wateredUntil ?? 0), now) -
				Math.max(+plot.plantedAt, +(plot.wateredAt ?? 0)),
		);
		const grown = ((plot.growthTime ?? 0) + live) * growthFactor;
		return grown >= berry.growthTime ? [{ plot, grown }] : [];
	});
};

export const harvestBerries = (userId: string, replant: boolean) => {
	const harvestable = _getHarvestablePlants(userId);
	if (!harvestable.length) return [];
	console.log(harvestable);

	const harvestMult =
		1 + getUpgradeLevel(userId, FarmUpgradeKey.FERTILIZER) * 0.25;

	const ofEach = Object.values(BerryKey)
		.map((b) => {
			return {
				berry: b,
				plots: harvestable
					.filter((p) => p.plot.berry === b)
					.map((p) => p.plot.plotNum),
			};
		})
		.filter((berryAndPlots) => berryAndPlots.plots.length);
	console.log(ofEach);

	try {
		return db.transaction((tx) => {
			digBerries(
				userId,
				harvestable.map((p) => p.plot.plotNum),
			);

			if (replant) {
				let rollback = false;

				ofEach.forEach((berryAndPlots) => {
					const planted = _plantBerries(
						userId,
						berryAndPlots.plots,
						BERRIES[berryAndPlots.berry],
					);
					if (planted === null) rollback = true;
				});

				if (rollback) {
					tx.rollback();
				}
			}

			return ofEach
				.map((berryAndPlots) => {
					return {
						berry: berryAndPlots.berry,
						plants: berryAndPlots.plots.length,
						amount: berryAndPlots.plots
							.map(() =>
								Math.random() < harvestMult % 1
									? Math.ceil(harvestMult)
									: Math.floor(harvestMult),
							)
							.reduce((a, b) => a + b, 0),
					};
				})
				.map((berryAndAmount) => {
					return {
						amount: berryAndAmount.amount,
						plants: berryAndAmount.plants,
						row: _addBerries(
							userId,
							berryAndAmount.berry,
							berryAndAmount.amount,
						)[0],
					};
				});
		});
	} catch (e) {
		if (e instanceof TransactionRollbackError) return null;
		throw e;
	}
};

const _handleAssistants = (userId: string, addingSeeds?: BerryKey) => {
	const assistants = getUpgradeLevel(userId, FarmUpgradeKey.GUBBY_ASSISTANTS);
	if (!assistants) return [];

	const harvestMult =
		1 + getUpgradeLevel(userId, FarmUpgradeKey.FERTILIZER) * 0.25;
	const inv = _getInventory(userId);

	const harvestable = _getHarvestablePlants(userId)
		.filter((p) => p.plot.plotNum <= assistants)
		.sort((a, b) => a.plot.plotNum - b.plot.plotNum)
		.flatMap((p) => {
			if (!p.plot.berry) return [];
			const berry = p.plot.berry as BerryKey;
			const invrow = inv.find((r) => r.berryId === p.plot.berry);
			if (!invrow) return [];

			const seeds = invrow.seeds;
			let seedsUsed = 0;
			let berriesToAdd = 0;

			while (p.grown > BERRIES[berry].growthTime && seedsUsed < seeds) {
				seedsUsed += 1;
				berriesToAdd +=
					Math.random() < harvestMult % 1
						? Math.ceil(harvestMult)
						: Math.floor(harvestMult);
				p.grown =
					berry === addingSeeds ? 0 : p.grown - BERRIES[berry].growthTime;
			}

			if (!seedsUsed) return [];

			invrow.seeds -= seedsUsed;
			invrow.berries += berriesToAdd;

			return [p];
		});
	if (!harvestable.length) return [];

	const now = Date.now();
	const growthFactor = growthRate(userId);

	db.insert(farmPlots)
		.values(
			harvestable.map((p) =>
				Object.assign(p.plot, {
					plantedAt: new Date(now),
					growthTime: Math.ceil(p.grown / growthFactor),
				}),
			),
		)
		.onConflictDoUpdate({
			target: [farmPlots.userId, farmPlots.plotNum],
			set: {
				plantedAt: sql`excluded.plantedAt`,
				growthTime: sql`excluded.growthTime`,
			},
		})
		.run();

	return db
		.insert(farmBerries)
		.values(inv)
		.onConflictDoUpdate({
			target: [farmBerries.userId, farmBerries.berryId],
			set: {
				berries: sql`excluded.berries`,
				seeds: sql`excluded.seeds`,
			},
		})
		.returning()
		.all();
};

export const digBerries = (userId: string, plotNum: number | number[]) => {
	const plots = [plotNum].flat();
	if (!plots.length) return [];
	return db
		.update(farmPlots)
		.set({ berry: null, plantedAt: null, growthTime: null })
		.where(and(eq(farmPlots.userId, userId), inArray(farmPlots.plotNum, plots)))
		.returning()
		.all();
};

export const millBerries = (userId: string, berry: Berry, amount: number) => {
	const millMult =
		1 + getUpgradeLevel(userId, FarmUpgradeKey.BETTER_MILLS) * 0.5;

	return db.transaction(() => {
		const milled = _removeBerries(userId, berry.name, amount);
		if (milled === null) return null;
		const result = Array.from({ length: amount }, () =>
			Math.random() < millMult % 1 ? Math.ceil(millMult) : Math.floor(millMult),
		).reduce((a, b) => (a += b), 0);
		return {
			result,
			row: _addSeeds(userId, berry.name, result)[0],
		};
	});
};

export const sellBerries = (userId: string, berry: Berry, amount: number) => {
	const value = Math.floor(amount / 5) * berry.sellVal;
	return db.transaction(() => {
		const sold = _removeBerries(userId, berry.name, amount);
		if (sold === null) return null;
		return {
			remaining: sold,
			worth: value,
			balance: addBalance(userId, value),
		};
	});
};

// ----- UPGRADES -----
// called when any upgrade row missing
const _initUpgrades = (userId: string) => {
	const upgs = db
		.insert(farmUpgrades)
		.values(
			Object.values(FarmUpgradeKey).map((u) => {
				return { userId: userId, upgradeId: u, level: 0 };
			}),
		)
		.onConflictDoNothing()
		.returning()
		.all();
	return upgs;
};

export const getUpgrades = (userId: string) => {
	const upgs = db
		.select()
		.from(farmUpgrades)
		.where(eq(farmUpgrades.userId, userId))
		.all();
	const owned = new Set(upgs.map((u) => u.upgradeId));

	if (!Object.values(FarmUpgradeKey).every((u) => owned.has(u))) {
		return [...upgs, ..._initUpgrades(userId)];
	} else return upgs;
};

export const getUpgradeLevel = (userId: string, upgrade: FarmUpgradeKey) => {
	const [upg] = db
		.select()
		.from(farmUpgrades)
		.where(
			and(eq(farmUpgrades.userId, userId), eq(farmUpgrades.upgradeId, upgrade)),
		)
		.limit(1)
		.all();

	return upg ? upg.level : 0;
};

const _incrementUpgrade = (userId: string, upgrade: FarmUpgradeKey) => {
	return db
		.insert(farmUpgrades)
		.values({ userId: userId, upgradeId: upgrade, level: 1 })
		.onConflictDoUpdate({
			target: [farmUpgrades.userId, farmUpgrades.upgradeId],
			set: { level: sql`${farmUpgrades.level} + 1` },
		})
		.returning()
		.all();
};

export const buyUpgrade = (userId: string, upgrade: FarmUpgradeKey) => {
	const current = getUpgradeLevel(userId, upgrade);
	const upg = FARM_UPGRADES[upgrade];
	if (upg.maxlevel && current >= upg.maxlevel) return null;

	return db.transaction(() => {
		const berries = _removeBerries(userId, upg.berry, upg.cost(current));
		if (berries !== null) _incrementUpgrade(userId, upgrade);
		return berries;
	});
};

export const growthRate = (userId: string) => {
	return 1 + getUpgradeLevel(userId, FarmUpgradeKey.MORE_MULCH) * 0.2;
};
