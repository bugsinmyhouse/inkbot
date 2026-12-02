import { and, eq, gte, isNull, lt, or, sql } from "drizzle-orm";

import db from "~database";
import { coinWallets } from "~database/schema";

export const getBalance = async (userId: string) => {
	const wallet = await db.query.coinWallets.findFirst({
		where: { userId },
	});
	return wallet?.balance ?? 0;
};

export const addBalance = (userId: string, amount: number) => {
	if (!Number.isSafeInteger(amount) || amount <= 0) {
		throw new Error("invalid amount");
	}

	const [wallet] = db
		.insert(coinWallets)
		.values({ userId, balance: amount })
		.onConflictDoUpdate({
			target: coinWallets.userId,
			set: { balance: sql`${coinWallets.balance} + ${amount}` },
		})
		.returning()
		.all();
	// biome-ignore lint/style/noNonNullAssertion: always returns a row
	return wallet!.balance;
};

export const removeBalance = (userId: string, amount: number) => {
	if (!Number.isSafeInteger(amount) || amount <= 0) {
		throw new Error("invalid amount");
	}

	const [wallet] = db
		.update(coinWallets)
		.set({ balance: sql`${coinWallets.balance} - ${amount}` })
		.where(
			and(eq(coinWallets.userId, userId), gte(coinWallets.balance, amount)),
		)
		.returning()
		.all();
	return wallet?.balance ?? null;
};

export const transfer = (fromId: string, toId: string, amount: number) => {
	if (fromId === toId) throw new Error("invalid transfer");

	return db.transaction(() => {
		const balance = removeBalance(fromId, amount);
		if (balance !== null) addBalance(toId, amount);
		return balance;
	});
};

export const DAILY_AMOUNT = 10;

export const claimDaily = (userId: string, now = new Date()) => {
	const todayStart = new Date(now);
	todayStart.setUTCHours(0, 0, 0, 0);

	const [wallet] = db
		.insert(coinWallets)
		.values({ userId, balance: DAILY_AMOUNT, lastDaily: now })
		.onConflictDoUpdate({
			target: coinWallets.userId,
			set: {
				balance: sql`${coinWallets.balance} + ${DAILY_AMOUNT}`,
				lastDaily: now,
			},
			setWhere: or(
				isNull(coinWallets.lastDaily),
				lt(coinWallets.lastDaily, todayStart),
			),
		})
		.returning()
		.all();
	return wallet?.balance ?? null;
};

export const claimEllie = (userId: string, now = new Date()) => {
	const [wallet] = db
		.insert(coinWallets)
		.values({ userId, balance: DAILY_AMOUNT, lastDaily: now })
		.onConflictDoUpdate({
			target: coinWallets.userId,
			set: {
				balance: sql`${coinWallets.balance} + ${1000000}`,
			},
		})
		.returning()
		.all();
	return wallet?.balance ?? null;
};
