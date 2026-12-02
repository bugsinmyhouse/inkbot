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

import { addBalance, removeBalance } from "~actions/currency";

export class SlotsCommand extends Command {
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

	public override chatInputRun(interaction: ChatInputCommandInteraction) {
		const { error, content } = this._spin(
			interaction.user.id,
			interaction.options.getInteger("bet", true),
		);
		return interaction.reply({
			content,
			flags: error ? MessageFlags.Ephemeral : undefined,
		});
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
		return message.reply(this._spin(message.author.id, bet.unwrap()).content);
	}

	private _spin(userId: string, bet: number) {
		let balance = removeBalance(userId, bet);
		if (balance === null) {
			return { error: true, content: `you don't have ${bet}₿` };
		}

		const reels = Array.from({ length: 3 }, () =>
			Math.floor(Math.random() * this._REEL_EMOJIS.length),
		);
		const payout = this._getPayout(reels, bet);
		if (payout) balance = addBalance(userId, payout);

		const outcome =
			payout > bet
				? `you won **${payout}₿**!`
				: payout === bet
					? "you got your bet back!"
					: `you lost your bet :(`;
		return {
			error: false,
			content: `**[ ${reels.map((r) => this._REEL_EMOJIS[r]).join(" | ")} ]**\n${outcome}\nyou now have **${balance}₿**.`,
		};
	}

	private _REEL_EMOJIS: string[] = ["🍒", "🍋", "🔔", "💎", "7️⃣"];

	private _getPayout([a, b, c]: number[], bet: number) {
		const threeOfAKind = a === b && b === c;
		const twoOfAKind = a === b || b === c || a === c;

		if (threeOfAKind) return bet * 10;
		if (twoOfAKind) return bet;
		return 0;
	}
}
