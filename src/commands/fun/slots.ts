import { setTimeout as sleep } from "node:timers/promises";
import {
	type ApplicationCommandRegistry,
	type Args,
	type Awaitable,
	Command,
} from "@sapphire/framework";
import {
	type ChatInputCommandInteraction,
	type Message,
	MessageFlags,
} from "discord.js";
import { exhaustMap, finalize, interval, take } from "rxjs";

import { addBalance, removeBalance } from "~actions/currency";

//// Slots payouts (cherries must be left justified)
// Sevens = 50x, odds = 1/1000, r1 = 1/10, r2 = 1/10, r3 = 1/10
// Diamonds = 30x, odds = 2/1000, r1 = 2/10, r2 = 1/10, r3 = 1/10
// Bells = 20x, odds = 8/1000, r1 = 2/10, r2 = 2/10, r3 = 2/10
// Lemons = 10x, odds = 16/1000, r1 = 2/10, r2 = 2/10, r3 = 4/10
// 3 Cherries = 5x, odds = 24/1000, r1 = 3/10, r2 = 4/10, r3 = 2/10
// 2 Cherries = 2x, odds = 96/1000
// 1 Cherry = 1x, 180/1000
// Nothing = 0x, odds = 673/1000
// Expected Return = .0 + .180 + .192 + .120 + .160 + .160 + .060 + .100 = .922

export class SlotsCommand extends Command {
	private _REEL_MAPPINGS = ["🍒", "🍋", "🔔", "💎", "7️⃣"];
	private _REEL_ONE = [0, 0, 0, 1, 1, 2, 2, 3, 3, 4];
	private _REEL_TWO = [0, 0, 0, 0, 1, 1, 2, 2, 3, 4];
	private _REEL_THREE = [0, 0, 1, 1, 1, 1, 2, 2, 3, 4];
	private _INTERVAL = 300;
	private _FRAMES = 14;

	public constructor(context: Command.LoaderContext, options: Command.Options) {
		super(context, {
			...options,
			name: "slots",
			description: "bet ₿inkycoin on the slot machine",
		});
	}

	public override registerApplicationCommands(
		registry: ApplicationCommandRegistry,
	): Awaitable<void> {
		registry.registerChatInputCommand(
			(builder) => {
				return builder
					.setName(this.name)
					.setDescription(this.description)
					.addIntegerOption((option) => {
						return option
							.setName("bet")
							.setDescription("how much to bet")
							.setRequired(true)
							.setMinValue(1);
					});
			},
			{
				idHints: [
					// prod
					"1577501114935410728",
					// rin dev
					"1577497650830245988",
				],
			},
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		const bet = interaction.options.getInteger("bet", true);
		const { error, content, outcome, result } = this._initSpin(
			interaction.user.id,
			bet,
		);

		if (error)
			return interaction.reply({
				content,
				flags: MessageFlags.Ephemeral,
			});

		const sent = await interaction.reply(content);

		interval(this._INTERVAL)
			.pipe(
				take(this._FRAMES),
				exhaustMap((i) =>
					interaction.editReply(this._editSpin(outcome, i)).catch(() => {}),
				),
				finalize(() => {
					const finalized = this._finalizeSpin(outcome, bet, result);
					void this._editWithRetry((c) => interaction.editReply(c), finalized);
				}),
			)
			.subscribe();

		return sent;
	}

	public override async messageRun(message: Message, args: Args) {
		const bet = await args.pickResult("integer", {
			minimum: 1,
			maximum: Number.MAX_SAFE_INTEGER,
		});
		if (bet.isErr()) {
			return message.reply(
				`usage: \`${args.commandContext.commandPrefix}${args.commandContext.commandName} <bet>\``,
			);
		}
		const betval = bet.unwrap();

		const init = this._initSpin(message.author.id, betval);
		if (init.error) return message.reply(init.content);

		const sent = await message.reply(init.content);

		interval(this._INTERVAL)
			.pipe(
				take(this._FRAMES),
				exhaustMap((i) =>
					sent.edit(this._editSpin(init.outcome, i)).catch(() => {}),
				),
				finalize(() => {
					const finalized = this._finalizeSpin(
						init.outcome,
						betval,
						init.result,
					);
					void this._editWithRetry((c) => sent.edit(c), finalized);
				}),
			)
			.subscribe();

		return sent;
	}

	private _initSpin(userId: string, bet: number) {
		let balance = removeBalance(userId, bet);

		if (balance === null) {
			return {
				error: true,
				content: `you don't have ${bet}₿`,
				outcome: [0],
				result: 0,
			};
		}

		const reelOutcomes = [
			Math.floor(Math.random() * 10),
			Math.floor(Math.random() * 10),
			Math.floor(Math.random() * 10),
		];
		const trueReels = [
			this._REEL_ONE[reelOutcomes[0] || 0] || 0,
			this._REEL_TWO[reelOutcomes[1] || 0] || 0,
			this._REEL_THREE[reelOutcomes[2] || 0] || 0,
		];
		const displayReels = Array.from({ length: 3 }, () =>
			Math.floor(Math.random() * this._REEL_MAPPINGS.length),
		);

		const payout = this._getPayout(trueReels);
		if (payout) {
			balance = addBalance(userId, payout * bet);
		}

		return {
			error: false,
			content: `**[ ${displayReels.map((r) => this._REEL_MAPPINGS[r]).join(" | ")} ]**\nspinning!\n`,
			outcome: reelOutcomes,
			result: balance || 0,
		};
	}

	private _editSpin(outcome: number[], index: number) {
		let i = 0;

		// psuedo random spinning reels
		const reels = Array.from({ length: 3 }, () =>
			Math.floor(
				((outcome[(2 + i++) % 3] || 0) + i * index) %
					this._REEL_MAPPINGS.length,
			),
		);

		// lock in correct result left to right as time goes on
		if (index > 2) reels[0] = this._REEL_ONE[outcome[0] || 0] || 0;
		if (index > 6) reels[1] = this._REEL_TWO[outcome[1] || 0] || 0;

		return `**[ ${reels.map((r) => this._REEL_MAPPINGS[r]).join(" | ")} ]**\nspinning!`;
	}

	private _finalizeSpin(outcome: number[], bet: number, balance: number) {
		const reels = [
			this._REEL_ONE[outcome[0] || 0] || 0,
			this._REEL_TWO[outcome[1] || 0] || 0,
			this._REEL_THREE[outcome[2] || 0] || 0,
		];
		const payout = this._getPayout(reels);

		let message: string;
		switch (payout) {
			case 50:
				message = `🎊💰🎉 ***50x MEGA JACKPOT!*** 🎊💰🎉`;
				break;
			case 30:
			case 20:
			case 10:
				message = `🎉🎊 **${payout}x jackpot!** 🎊🎉`;
				break;
			case 5:
			case 2:
				message = `🎉 ${payout}x payout! 🎉`;
				break;
			case 1:
				message = `1x payout!`;
				break;
			default:
				message = `you got nothing...`;
		}

		if (payout) {
			message += `\nyou win **${payout * bet}₿**\nyou now have ${balance}₿`;
		}

		return `**[ ${reels.map((r) => this._REEL_MAPPINGS[r]).join(" | ")} ]**\n${message}`;
	}

	private _getPayout(reels: number[]) {
		if ([reels[0], reels[1], reels[2]].every((r) => r === 4)) return 50; // Sevens
		if ([reels[0], reels[1], reels[2]].every((r) => r === 3)) return 30; // Diamonds
		if ([reels[0], reels[1], reels[2]].every((r) => r === 2)) return 20; // Bells
		if ([reels[0], reels[1], reels[2]].every((r) => r === 1)) return 10; // Lemons
		if (!reels[0] && !reels[1] && !reels[2]) return 5; // 3 Cherries
		if (!reels[0] && !reels[1]) return 2; // 2 Cherries
		if (!reels[0]) return 1; // 1 Cherry
		return 0;
	}

	private async _editWithRetry(
		edit: (content: string) => Promise<unknown>,
		content: string,
	) {
		for (let attempt = 1; attempt <= 3; attempt++) {
			try {
				await edit(content);
				return;
			} catch (err) {
				if (attempt === 3) {
					console.error("failed to show final slots result", err);
					return;
				}
				await sleep(1e3 * attempt);
			}
		}
	}
}
