import type {
	ApplicationCommandRegistry,
	Args,
	Awaitable,
} from "@sapphire/framework";
import { Subcommand } from "@sapphire/plugin-subcommands";
import {
	type ChatInputCommandInteraction,
	type Guild,
	InteractionContextType,
	type Message,
	MessageFlags,
	TimestampStyles,
	time,
	type User,
} from "discord.js";

import {
	claimDaily,
	DAILY_AMOUNT,
	getBalance,
	getTopWallets,
	transfer,
} from "~actions/currency";
import { replyPaginatedList } from "~utils/pagination";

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
				{
					name: "balance",
					chatInputRun: "chatInputBalance",
					messageRun: "messageBalance",
				},
				{
					name: "send",
					chatInputRun: "chatInputSend",
					messageRun: "messageSend",
				},
				{
					name: "daily",
					chatInputRun: "chatInputDaily",
					messageRun: "messageDaily",
				},
				{
					name: "top",
					chatInputRun: "chatInputTop",
					messageRun: "messageTop",
				},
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
					})
					.addSubcommand((command) => {
						return command
							.setName("top")
							.setDescription("lists the richest members of the server");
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
		return interaction.reply(await this._balance(interaction.user, user));
	}

	public async messageBalance(message: Message, args: Args) {
		const user = (await args.pickResult("user")).unwrapOr(message.author);
		return message.reply(await this._balance(message.author, user));
	}

	public chatInputSend(interaction: ChatInputCommandInteraction) {
		const { error, ...reply } = this._send(
			interaction.user,
			interaction.inGuild(),
			interaction.options.getUser("user", true),
			interaction.options.getInteger("amount", true),
		);
		return interaction.reply({
			...reply,
			flags: error ? MessageFlags.Ephemeral : undefined,
		});
	}

	public async messageSend(message: Message, args: Args) {
		const user = await args.pickResult("user");
		const amount = await args.pickResult("integer", {
			minimum: 1,
			maximum: Number.MAX_SAFE_INTEGER,
		});
		if (user.isErr() || amount.isErr()) {
			return message.reply(
				`usage: \`${args.commandContext.commandPrefix}${args.commandContext.commandName} send <user> <amount>\``,
			);
		}
		const { error: _, ...reply } = this._send(
			message.author,
			message.inGuild(),
			user.unwrap(),
			amount.unwrap(),
		);
		return message.reply(reply);
	}

	public chatInputDaily(interaction: ChatInputCommandInteraction) {
		const { error, content } = this._daily(interaction.user);
		return interaction.reply({
			content,
			flags: error ? MessageFlags.Ephemeral : undefined,
		});
	}

	public messageDaily(message: Message) {
		return message.reply(this._daily(message.author).content);
	}

	public async chatInputTop(interaction: ChatInputCommandInteraction) {
		if (!interaction.guild) {
			return interaction.reply({
				content: "leaderboards only work in a server",
				flags: MessageFlags.Ephemeral,
			});
		}
		return this._top(interaction, interaction.guild);
	}

	public async messageTop(message: Message) {
		if (!message.guild) {
			return message.reply("leaderboards only work in a server");
		}
		return this._top(message, message.guild);
	}

	private async _balance(self: User, user: User) {
		const balance = await getBalance(user.id);
		const who = user.id === self.id ? "you have" : `${user} has`;
		return `${who} **${balance}₿**`;
	}

	private async _top(
		target: ChatInputCommandInteraction | Message,
		guild: Guild,
	) {
		const wallets = getTopWallets(100);
		const members = wallets.length
			? await guild.members.fetch({ user: wallets.map((w) => w.userId) })
			: new Map();
		const lines = wallets
			.filter((w) => members.has(w.userId))
			.map((w, i) => `${i + 1}. <@${w.userId}> **${w.balance}₿**`);
		if (!lines.length) {
			return target.reply("nobody here has any ₿inkycoin yet");
		}

		return replyPaginatedList(target, `richest in ${guild.name}`, lines, false);
	}

	private _send(self: User, inGuild: boolean, user: User, amount: number) {
		if (!inGuild) {
			return {
				error: true,
				content: "you can only send ₿inkycoin in a server",
			};
		}

		if (user.id === self.id || user.bot) {
			return {
				error: true,
				content: "you can't send ₿inkycoin to yourself or a bot",
			};
		}

		const balance = transfer(self.id, user.id, amount);
		if (balance === null) {
			return { error: true, content: `you don't have ${amount}₿` };
		}

		return {
			error: false,
			content: `${self} sent **${amount}₿** to ${user}`,
			allowedMentions: { users: [user.id] },
		};
	}

	private _daily(self: User) {
		const balance = claimDaily(self.id);
		if (balance === null) {
			const nextDaily = new Date();
			nextDaily.setUTCHours(24, 0, 0, 0);
			return {
				error: true,
				content: `you already claimed today's ₿inkycoin, come back ${time(nextDaily, TimestampStyles.RelativeTime)} (midnight UTC)`,
			};
		}
		return {
			error: false,
			content: `you claimed **${DAILY_AMOUNT}₿**!\nyou now have **${balance}₿**.`,
		};
	}
}
