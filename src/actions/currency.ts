import { and, eq, gte, isNull, lt, or, sql } from "drizzle-orm";

import db from "~database";
import { coinWallets } from "~database/schema";

export const DAILY_AMOUNT = 10;

export const getBalance = async (userId: string) => {
	const wallet = await db.query.coinWallets.findFirst({
		where: { userId },
	});
	return wallet?.balance ?? 0;
};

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

export const transfer = (fromId: string, toId: string, amount: number) => {
	if (!Number.isSafeInteger(amount) || amount <= 0 || fromId === toId) {
		throw new Error("invalid transfer");
	}

	return db.transaction((tx) => {
		const [from] = tx
			.update(coinWallets)
			.set({ balance: sql`${coinWallets.balance} - ${amount}` })
			.where(
				and(eq(coinWallets.userId, fromId), gte(coinWallets.balance, amount)),
			)
			.returning()
			.all();
		if (!from) return null;

		tx.insert(coinWallets)
			.values({ userId: toId, balance: amount })
			.onConflictDoUpdate({
				target: coinWallets.userId,
				set: { balance: sql`${coinWallets.balance} + ${amount}` },
			})
			.run();
		return from.balance;
	});
};
