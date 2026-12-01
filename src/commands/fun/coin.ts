import type {
	ApplicationCommandRegistry,
	Awaitable,
} from "@sapphire/framework";
import { Subcommand } from "@sapphire/plugin-subcommands";
import {
	type ChatInputCommandInteraction,
	InteractionContextType,
	MessageFlags,
	TimestampStyles,
	time,
} from "discord.js";

import {
	claimDaily,
	DAILY_AMOUNT,
	getBalance,
	transfer,
} from "~actions/currency";

export class CoinCommand extends Subcommand {
	public constructor(
		context: Subcommand.LoaderContext,
		options: Subcommand.Options,
	) {
		super(context, {
			...options,
			name: "coin",
			aliases: ["binkycoin", "bc"],
			description: "₿inkycoin, the world's worst currency",
			subcommands: [
				{ name: "balance", chatInputRun: "chatInputBalance" },
				{ name: "send", chatInputRun: "chatInputSend" },
				{ name: "daily", chatInputRun: "chatInputDaily" },
			],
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
					.setContexts(
						InteractionContextType.Guild,
						InteractionContextType.BotDM,
					)
					.addSubcommand((command) => {
						return command
							.setName("balance")
							.setDescription("check a ₿inkycoin balance")
							.addUserOption((option) => {
								return option
									.setName("user")
									.setDescription("whose balance to check (defaults to you)");
							});
					})
					.addSubcommand((command) => {
						return command
							.setName("send")
							.setDescription("send ₿inkycoin to someone")
							.addUserOption((option) => {
								return option
									.setName("user")
									.setDescription("who to send to")
									.setRequired(true);
							})
							.addIntegerOption((option) => {
								return option
									.setName("amount")
									.setDescription("how much to send")
									.setRequired(true)
									.setMinValue(1);
							});
					})
					.addSubcommand((command) => {
						return command
							.setName("daily")
							.setDescription(`claim your daily ${DAILY_AMOUNT}₿`);
					});
			},
			{
				idHints: [
					// prod
					"1577114841464967339",
					// rin dev
					"1577109143616098397",
				],
			},
		);
	}

	public async chatInputBalance(interaction: ChatInputCommandInteraction) {
		const user = interaction.options.getUser("user") ?? interaction.user;
		const balance = await getBalance(user.id);
		const who = user.id === interaction.user.id ? "you have" : `${user} has`;
		return interaction.reply(`${who} **${balance}₿**`);
	}

	public chatInputSend(interaction: ChatInputCommandInteraction) {
		if (!interaction.inGuild()) {
			return interaction.reply({
				content: "you can only send ₿inkycoin in a server",
				flags: MessageFlags.Ephemeral,
			});
		}

		const user = interaction.options.getUser("user", true);
		const amount = interaction.options.getInteger("amount", true);

		if (user.id === interaction.user.id || user.bot) {
			return interaction.reply({
				content: "you can't send ₿inkycoin to yourself or a bot",
				flags: MessageFlags.Ephemeral,
			});
		}

		const balance = transfer(interaction.user.id, user.id, amount);
		if (balance === null) {
			return interaction.reply({
				content: `you don't have ${amount}₿`,
				flags: MessageFlags.Ephemeral,
			});
		}

		return interaction.reply({
			content: `${interaction.user} sent **${amount}₿** to ${user}`,
			allowedMentions: { users: [user.id] },
		});
	}

	public chatInputDaily(interaction: ChatInputCommandInteraction) {
		const balance = claimDaily(interaction.user.id);
		if (balance === null) {
			const nextDaily = new Date();
			nextDaily.setUTCHours(24, 0, 0, 0);
			return interaction.reply({
				content: `you already claimed today's ₿inkycoin, come back ${time(nextDaily, TimestampStyles.RelativeTime)} (midnight UTC)`,
				flags: MessageFlags.Ephemeral,
			});
		}
		return interaction.reply(
			`you claimed **${DAILY_AMOUNT}₿**! you now have **${balance}₿**`,
		);
	}
}
