import type {
	ApplicationCommandRegistry,
	Args,
	Awaitable,
} from "@sapphire/framework";
import { Subcommand } from "@sapphire/plugin-subcommands";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	type ChatInputCommandInteraction,
	EmbedBuilder,
	InteractionContextType,
	type Message,
	MessageFlags,
} from "discord.js";
import { getBalance } from "~actions/currency";
import {
	buyPlot,
	buySeeds,
	buyUpgrade,
	digBerries,
	getInventory,
	getPlots,
	getUpgradeLevel,
	getUpgrades,
	growthRate,
	harvestBerries,
	millBerries,
	plantBerries,
	sellBerries,
	waterPlots,
} from "~actions/farming";

export const EXPANSION_COST = (ownedPlots: number) => 4 ** (ownedPlots - 1) * 5;

export enum BerryKey {
	BINKY = "binky",
	GOOGIS = "googis",
	SNUDGE = "snudge",
}

const validateBerry = (berry: string) => {
	return Object.values(BerryKey).includes(
		berry.toString().toLowerCase() as BerryKey,
	);
};

export class Berry {
	name: BerryKey;
	seedCost: number;
	sellVal: number;
	growthTime: number;

	constructor(
		name: BerryKey,
		seedCost: number,
		sellVal: number,
		growthMinutes: number,
	) {
		this.name = name;
		this.seedCost = seedCost;
		this.sellVal = sellVal;
		this.growthTime = growthMinutes * 60 * 1e3;
	}
}

export const BERRIES: Record<BerryKey, Berry> = {
	[BerryKey.BINKY]: new Berry(BerryKey.BINKY, 2, 5, 3),
	[BerryKey.GOOGIS]: new Berry(BerryKey.GOOGIS, 10, 20, 15),
	[BerryKey.SNUDGE]: new Berry(BerryKey.SNUDGE, 50, 50, 45),
};

export enum FarmUpgradeKey {
	WATERING_CAN = "watering_can",
	FERTILIZER = "fertilizer",
	BETTER_MILLS = "better_mills",
	MORE_MULCH = "more_mulch",
	GUBBY_ASSISTANTS = "gubby_assistants",
}

export class FarmUpgrade {
	name: FarmUpgradeKey;
	description: (level: number) => string;
	cost: (level: number) => number;
	berry: BerryKey;
	maxlevel: number; // 0 = uncapped

	constructor(
		name: FarmUpgradeKey,
		description: (level: number) => string,
		cost: (level: number) => number,
		berry: BerryKey,
		maxlevel: number = 0,
	) {
		this.name = name;
		this.description = description;
		this.cost = cost;
		this.berry = berry;
		this.maxlevel = maxlevel;
	}
}

export const FARM_UPGRADES: Record<FarmUpgradeKey, FarmUpgrade> = {
	[FarmUpgradeKey.WATERING_CAN]: new FarmUpgrade(
		FarmUpgradeKey.WATERING_CAN,
		(level) =>
			`+5 mins to watering duration ${level ? `(currently: +${level * 5})` : ""}`,
		(level) => level ** 2 + 1,
		BerryKey.BINKY,
	),
	[FarmUpgradeKey.FERTILIZER]: new FarmUpgrade(
		FarmUpgradeKey.FERTILIZER,
		(level) =>
			`+25% for an extra berry on harvest ${level ? `(currently: +${level * 25}%)` : ""}`,
		(level) => Math.floor(1.6 ** level * 5),
		BerryKey.BINKY,
	),
	[FarmUpgradeKey.BETTER_MILLS]: new FarmUpgrade(
		FarmUpgradeKey.BETTER_MILLS,
		(level) =>
			`+50% for an extra seed when milling ${level ? `(currently: +${level * 50}%)` : ""}`,
		(level) => Math.floor(2 ** level),
		BerryKey.GOOGIS,
	),
	[FarmUpgradeKey.MORE_MULCH]: new FarmUpgrade(
		FarmUpgradeKey.MORE_MULCH,
		(level) =>
			`+20% growth speed for all plants ${level ? `(currently: +${level * 20}%)` : ""}`,
		(level) => Math.floor(1.6 ** level * 3 + 0.6),
		BerryKey.GOOGIS,
	),
	[FarmUpgradeKey.GUBBY_ASSISTANTS]: new FarmUpgrade(
		FarmUpgradeKey.GUBBY_ASSISTANTS,
		() =>
			`gubby assistants will harvest and replant for you while you have seeds! (one plot per assistant)`,
		(level) =>
			((n: number) => {
				let a = 1;
				let b = 2;

				while (n--) {
					b = a + b;
					a = b - a;
					b = a + b;
					a = b - a;
				}

				return b;
			})(level),
		BerryKey.SNUDGE,
	),
};

const ORDERED_UPGRADES = () => {
	return [
		FarmUpgradeKey.WATERING_CAN,
		FarmUpgradeKey.FERTILIZER,
		FarmUpgradeKey.MORE_MULCH,
		FarmUpgradeKey.BETTER_MILLS,
		FarmUpgradeKey.GUBBY_ASSISTANTS,
	].map((u) => FARM_UPGRADES[u]);
};

const TUTORIAL = [
	`**binky farming tutorial**`,
	`farming is very simple! the very basic steps look something like this:`,
	`- buy a seed`,
	`- plant the seed in an open plot`,
	`- water your plots so the plant can grow`,
	`- harvest once the plant is ready`,
	`NOTE: plant growth is paused while their plot is unwatered`,
	`once you have berries, you can spend them buy upgrades, mill them for more seeds, or sell them for ₿!`,
	`your first priority should be buying upgrades, as milling and selling wont be worth it without them`,
	`you can expand your farm and get more plots for berries with ₿`,
].join(`\n`);

// EXTRACTED LOGIC FOR BUTTON INTERACTIONS
export const _water = (userId: string) => {
	const waterTime =
		(2 + getUpgradeLevel(userId, FarmUpgradeKey.WATERING_CAN)) * 5;
	waterPlots(userId);
	return `your plots have been watered!\nthey will stay wet for ${waterTime} minutes`;
};

export const _harvest = (userId: string, replant: boolean) => {
	getInventory(userId); // process assistants first
	const result = harvestBerries(userId, replant);

	if (result === null) {
		return {
			content: `not enough seeds to replant!`,
			error: true,
		};
	} else if (!result.length) {
		return {
			content: `nothing ready to harvest!`,
			error: true,
		};
	} else {
		const response = [`bountiful harvest!`];
		result.forEach((r) => {
			if (r.row) {
				response.push(
					`+${r.amount} ${r.row.berryId} berr${r.amount === 1 ? "y" : "ies"} from ${r.plants} ${r.row.berryId} bush${r.plants === 1 ? "" : "es"}`,
				);
			}
		});

		return {
			content: response.join("\n"),
			error: false,
		};
	}
};

export const _expand = async (userId: string) => {
	const balance = await getBalance(userId);
	const currentPlots = getPlots(userId);
	const cost = EXPANSION_COST(currentPlots.length);
	const result = buyPlot(userId);

	if (result === null) {
		return {
			content: `expansion costs **${cost}₿**, you only have **${balance}₿**!`,
			error: true,
		};
	}

	return {
		content: `expansion purchased! you now have ${currentPlots.length + 1} plots, and have **${balance - cost}₿** left over.`,
		error: false,
	};
};

export const _buyUpgrade = (
	userId: string,
	upgrade: FarmUpgradeKey,
	buy: boolean = true,
) => {
	const upg = FARM_UPGRADES[upgrade];
	const level = getUpgradeLevel(userId, upgrade);
	const cost = upg.cost(level);
	const berries = getInventory(userId).find(
		(row) => row.berryId === upg.berry,
	)!.berries;

	if (cost > berries)
		return `this upgrade costs ${cost} ${upg.berry} berr${cost === 1 ? "y" : "ies"}, you only have ${berries}!`;

	if (!buy)
		return [
			`**${upgrade.replaceAll("_", " ")}** (level ${level}${upg.maxlevel ? `/${upg.maxlevel}` : ``}) - ${upg.description(level)}`,
			`this upgrade will cost ${cost} ${upg.berry} berr${cost === 1 ? "y" : "ies"}, you have ${berries}.`,
			`use \`/farm upgrade ${upgrade} buy\` to confirm purchase.`,
		].join("\n");

	const remaining = buyUpgrade(userId, upgrade);
	if (remaining === null)
		return `not enough ${upg.berry} berries to purchase this upgrade.`;

	return [
		`you bought **${upgrade.replaceAll("_", " ")}**, its now at level ${level + 1}!`,
		`you have ${remaining} remaining ${upg.berry} berr${remaining === 1 ? "y" : "ies"}.`,
	].join("\n");
};

export class FarmCommand extends Subcommand {
	public constructor(
		context: Subcommand.LoaderContext,
		options: Subcommand.Options,
	) {
		super(context, {
			...options,
			name: "farm",
			aliases: ["f"],
			description: "farm my berries... sell for ₿inkycoin...",
			subcommands: [
				{
					name: "help",
					chatInputRun: "chatInputHelp",
					messageRun: "messageHelp",
				},
				{
					name: "tutorial",
					chatInputRun: "chatInputTutorial",
					messageRun: "messageTutorial",
				},
				{
					name: "inventory",
					chatInputRun: "chatInputInventory",
					messageRun: "messageInventory",
				},
				{
					name: "water",
					chatInputRun: "chatInputWater",
					messageRun: "messageWater",
				},
				{
					name: "plots",
					chatInputRun: "chatInputPlots",
					messageRun: "messagePlots",
				},
				{
					name: "seed",
					chatInputRun: "chatInputSeed",
					messageRun: "messageSeed",
				},
				{
					name: "plant",
					chatInputRun: "chatInputPlant",
					messageRun: "messagePlant",
				},
				{
					name: "dig",
					chatInputRun: "chatInputDig",
					messageRun: "messageDig",
				},
				{
					name: "harvest",
					chatInputRun: "chatInputHarvest",
					messageRun: "messageHarvest",
				},
				{
					name: "mill",
					chatInputRun: "chatInputMill",
					messageRun: "messageMill",
				},
				{
					name: "expand",
					chatInputRun: "chatInputExpand",
					messageRun: "messageExpand",
				},
				{
					name: "sell",
					chatInputRun: "chatInputSell",
					messageRun: "messageSell",
				},
				{
					name: "upgrade",
					chatInputRun: "chatInputUpgrade",
					messageRun: "messageUpgrade",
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
							.setName("help")
							.setDescription(
								"list farming commands, or learn about a specific command",
							)
							.addStringOption((option) => {
								return option
									.setName("command")
									.setDescription("which command to learn about");
							});
					})
					.addSubcommand((command) => {
						return command.setName("tutorial").setDescription(`learn 2 farm!`);
					})
					.addSubcommand((command) => {
						return command
							.setName("water")
							.setDescription(`water your farm plots`);
					})
					.addSubcommand((command) => {
						return command
							.setName("inventory")
							.setDescription(`check your inventory`);
					})
					.addSubcommand((command) => {
						return command
							.setName("plots")
							.setDescription(`see the status of your plots`);
					})
					.addSubcommand((command) => {
						return command
							.setName("seed")
							.setDescription("buy seeds")
							.addStringOption((option) => {
								return option
									.setName("type")
									.setDescription("type of seed")
									.setChoices(
										...Object.values(BerryKey).map((b) => {
											return { name: b, value: b };
										}),
									);
							})
							.addIntegerOption((option) => {
								return option
									.setName("amount")
									.setDescription("amount to buy")
									.setMinValue(1);
							});
					})
					.addSubcommand((command) => {
						return command
							.setName("plant")
							.setDescription("plant seeds")
							.addStringOption((option) => {
								return option
									.setName("type")
									.setDescription("type of seed")
									.setChoices(
										...Object.values(BerryKey).map((b) => {
											return { name: b, value: b };
										}),
									)
									.setRequired(true);
							})
							.addStringOption((option) => {
								return option
									.setName("plot")
									.setDescription(
										"one or more plot numbers, eg. 1 2 3 or 1,2,3 or 1",
									)
									.setRequired(true);
							});
					})
					.addSubcommand((command) => {
						return command
							.setName("dig")
							.setDescription("dig up one or more plants")
							.addStringOption((option) => {
								return option
									.setName("plot")
									.setDescription(
										"one or more plot numbers, eg. 1 2 3 or 1,2,3 or 1",
									)
									.setRequired(true);
							});
					})
					.addSubcommand((command) => {
						return command
							.setName("harvest")
							.setDescription("harvest your crops!")
							.addStringOption((option) => {
								return option
									.setName("replant")
									.setDescription(
										"whether to replant the harvested plants (requires seeds)",
									)
									.setChoices(
										["replant", "no-replant"].map((b) => {
											return { name: b, value: b };
										}),
									)
									.setRequired(false);
							});
					})
					.addSubcommand((command) => {
						return command
							.setName("mill")
							.setDescription("mill berries into seeds")
							.addStringOption((option) => {
								return option
									.setName("type")
									.setDescription("type of berry")
									.setChoices(
										...Object.values(BerryKey).map((b) => {
											return { name: b, value: b };
										}),
									)
									.setRequired(true);
							})
							.addIntegerOption((option) => {
								return option
									.setName("amount")
									.setDescription("amount to mill (1 if left blank)")
									.setMinValue(1);
							});
					})
					.addSubcommand((command) => {
						return command
							.setName("expand")
							.setDescription("expand your farm!");
					})
					.addSubcommand((command) => {
						return command
							.setName("sell")
							.setDescription(
								"sell berries for ₿inkycoin! (only in multiples of 5)",
							)
							.addStringOption((option) => {
								return option
									.setName("type")
									.setDescription("type of berry")
									.setChoices(
										...Object.values(BerryKey).map((b) => {
											return { name: b, value: b };
										}),
									)
									.setRequired(true);
							})
							.addIntegerOption((option) => {
								return option
									.setName("amount")
									.setDescription("amount to sell (multiples of 5 only...)")
									.setMinValue(1)
									.setRequired(true);
							});
					})
					.addSubcommand((command) => {
						return command
							.setName("upgrade")
							.setDescription("buy upgrades with berries!")
							.addStringOption((option) => {
								return option
									.setName("id")
									.setDescription("id of the upgrade")
									.setChoices(
										...Object.values(FarmUpgradeKey).map((b) => {
											return { name: b, value: b };
										}),
									)
									.setRequired(false);
							});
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

	public async chatInputHelp(interaction: ChatInputCommandInteraction) {
		const subcommand = interaction.options.getString("command", false);
		return interaction.reply({
			content: await this._buildHelpResponse(subcommand),
			flags: MessageFlags.Ephemeral,
		});
	}

	public async messageHelp(message: Message, args: Args) {
		const subcommand = (await args.pickResult("string")).unwrapOr(null);
		return message.reply(await this._buildHelpResponse(subcommand));
	}

	public chatInputTutorial(interaction: ChatInputCommandInteraction) {
		return interaction.reply({
			content: TUTORIAL,
			flags: MessageFlags.Ephemeral,
		});
	}

	public messageTutorial(message: Message) {
		return message.reply(TUTORIAL);
	}

	public chatInputInventory(interaction: ChatInputCommandInteraction) {
		return interaction.reply({
			embeds: [this._inventoryEmbed(interaction.user.id)],
		});
	}

	public messageInventory(message: Message) {
		return message.reply(this._inventory(message.author.id));
	}

	public _inventory(userId: string) {
		const invRows = getInventory(userId);
		const response = [`your inventory:`, `=============`];

		invRows.forEach((row) => {
			if (!row.berries && !row.seeds) return;
			const berries = `${row.berries} ${row.berryId} berr${row.berries === 1 ? "y" : "ies"}`;
			const seeds = `${row.seeds} ${row.berryId} seed${row.seeds === 1 ? "" : "s"}`;
			response.push(`${berries} and ${seeds}`);
		});

		if (response.length === 2)
			response.push(
				`oh... you dont have anything :(`,
				`use \`/farm seed\` to purchase some seeds and get started!`,
			);

		return response.join("\n");
	}

	public _inventoryEmbed(userId: string) {
		const invRows = getInventory(userId);
		const embed = new EmbedBuilder().setTitle("your inventory:");

		invRows.forEach((row) => {
			if (!row.berries && !row.seeds) return;
			const berries = `${row.berries} berr${row.berries === 1 ? "y" : "ies"}`;
			const seeds = `${row.seeds} seed${row.seeds === 1 ? "" : "s"}`;
			embed.addFields({
				name: ``,
				value: `${row.berryId}: ${berries} and ${seeds}`,
			});
		});

		if (invRows.every((row) => !row.berries && !row.seeds)) {
			embed.addFields({ name: ``, value: `oh... you dont have anything :(` });
			embed.addFields({
				name: ``,
				value: `use \`/farm seed\` to purchase some seeds and get started!`,
			});
		}

		return embed;
	}

	public chatInputPlots(interaction: ChatInputCommandInteraction) {
		const response = this._plotsEmbed(interaction.user.id);
		return interaction.reply({
			embeds: [response.embed],
			components: [response.row],
		});
	}

	public messagePlots(message: Message) {
		return message.reply(this._plots(message.author.id));
	}

	public _plots(userId: string) {
		getInventory(userId); // for assistants
		const invRows = getPlots(userId);
		const growthMult = growthRate(userId);
		const now = Date.now();
		const response = [`your plots:`, `==================`];

		invRows
			.sort((a, b) => a.plotNum - b.plotNum)
			.forEach((plot) => {
				const wateredFor = +(plot.wateredUntil || 0) - now;

				if (!plot.berry) {
					const line =
						`plot ${plot.plotNum} (nothing) - ` + (wateredFor <= 0)
							? `not watered`
							: `watered for ${this._formatTime(wateredFor)}`;
					response.push(line);
				} else {
					const timeGrown =
						growthMult *
						((plot.growthTime || 0) +
							Math.max(
								0,
								Math.min(+(plot.wateredUntil || 0), now) -
									Math.max(+(plot.plantedAt || 0), +(plot.wateredAt || 0)),
							));
					const untilGrown =
						(BERRIES[plot.berry as BerryKey].growthTime - timeGrown) /
						growthMult;

					let line = `plot ${plot.plotNum} (${plot.berry})`;

					line +=
						untilGrown <= 0
							? ` - **ready for harvest**`
							: ` - ${this._formatTime(untilGrown / growthMult)} until grown`;
					line +=
						wateredFor <= 0
							? `; needs to be watered!`
							: `; watered for ${this._formatTime(wateredFor)}`;

					response.push(line);
				}
			});

		response.push(
			`==================`,
			`next expansion costs **${EXPANSION_COST(invRows.length)}₿**`,
		);

		return response.join("\n");
	}

	public _plotsEmbed(userId: string) {
		getInventory(userId); // for assistants
		const invRows = getPlots(userId);
		const growthMult = growthRate(userId);
		const now = Date.now();

		const embed = new EmbedBuilder().setTitle("your plots:");

		invRows
			.sort((a, b) => a.plotNum - b.plotNum)
			.forEach((plot) => {
				const field = {
					name: `plot ${plot.plotNum} (${plot.berry ?? "nothing"})`,
					value: ``,
				};
				const wateredFor = +(plot.wateredUntil || 0) - now;

				if (!plot.berry) {
					field.value =
						wateredFor <= 0
							? `not watered`
							: `watered for ${this._formatTime(wateredFor)}`;
				} else {
					const timeGrown =
						growthMult *
						((plot.growthTime || 0) +
							Math.max(
								0,
								Math.min(+(plot.wateredUntil || 0), now) -
									Math.max(+(plot.plantedAt || 0), +(plot.wateredAt || 0)),
							));
					const untilGrown =
						(BERRIES[plot.berry as BerryKey].growthTime - timeGrown) /
						growthMult;

					field.value =
						untilGrown <= 0
							? ` - **ready for harvest**`
							: ` - ${this._formatTime(untilGrown / growthMult)} until grown`;
					field.value +=
						wateredFor <= 0
							? `; needs to be watered!`
							: `; watered for ${this._formatTime(wateredFor)}`;
				}

				embed.addFields(field);
			});

		embed.addFields({
			name: `next expansion costs ${EXPANSION_COST(invRows.length)}₿`,
			value: "",
		});

		const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(`farm-water&${userId}`)
				.setLabel("water")
				.setStyle(ButtonStyle.Primary),
			new ButtonBuilder()
				.setCustomId(`farm-harvest&${userId}`)
				.setLabel("harvest")
				.setStyle(ButtonStyle.Secondary),
			new ButtonBuilder()
				.setCustomId(`farm-harvest-replant&${userId}`)
				.setLabel("harvest + replant")
				.setStyle(ButtonStyle.Secondary),
		);

		return { embed, row };
	}

	public chatInputWater(interaction: ChatInputCommandInteraction) {
		return interaction.reply({
			content: _water(interaction.user.id),
			flags: MessageFlags.Ephemeral,
		});
	}

	public messageWater(message: Message) {
		return message.reply(_water(message.author.id));
	}

	public chatInputSeed(interaction: ChatInputCommandInteraction) {
		const type = (
			interaction.options.getString("type", false) || ""
		).toLowerCase();
		const amount = interaction.options.getInteger("amount", false);

		if (!type) {
			return interaction.reply({
				content: this._listSeed(interaction.user.id),
				flags: MessageFlags.Ephemeral,
			});
		} else if (!validateBerry(type)) {
			return interaction.reply({
				content: `${type} is not a valid type of seed. omit type to see a list`,
				flags: MessageFlags.Ephemeral,
			});
		} else {
			const response = this._buySeed(
				interaction.user.id,
				type as BerryKey,
				amount || 1,
			);
			return interaction.reply({
				content: response,
				flags: response[0] === "t" ? MessageFlags.Ephemeral : undefined,
			});
		}
	}

	public async messageSeed(message: Message, args: Args) {
		const type = (await args.pickResult("string")).unwrapOr(undefined);
		const amount = (
			await args.pickResult("integer", {
				minimum: 1,
				maximum: Number.MAX_SAFE_INTEGER,
			})
		).unwrapOr(1);

		if (!type) {
			return message.reply(this._listSeed(message.author.id));
		} else if (!validateBerry(type)) {
			return message.reply(
				`${type} is not a valid type of seed. omit type to see a list`,
			);
		} else {
			return message.reply(
				this._buySeed(message.author.id, type as BerryKey, amount),
			);
		}
	}

	private _listSeed(userId: string) {
		const inventory = getInventory(userId);
		const growthMult = growthRate(userId);
		const response = [
			`seeds available for purchase:`,
			`===========================`,
		];

		Object.values(BerryKey).forEach((b) => {
			const berry = BERRIES[b];
			const row = inventory.find((r) => r.berryId === b)!;
			const time = this._formatTime(Math.ceil(berry.growthTime / growthMult));

			response.push(
				`${berry.name} seed (you own ${row.seeds}) - costs **${berry.seedCost}₿**, grows in ${time}, 5 sell for **${berry.sellVal}₿**`,
			);
		});

		return response.join("\n");
	}

	private _buySeed(userId: string, berry: BerryKey, amount: number = 1) {
		const bought = buySeeds(userId, BERRIES[berry], amount);

		if (bought === null) {
			return `this would cost **${BERRIES[berry].seedCost * amount}₿**, you dont have enough!`;
		} else {
			const seeds = getInventory(userId).find(
				(row) => row.berryId === berry,
			)!.seeds;
			return `you now have ${seeds} ${berry} seed${bought === 1 ? "s" : ""}, leaving you with **${bought}₿**!`;
		}
	}

	public chatInputPlant(interaction: ChatInputCommandInteraction) {
		const type = interaction.options.getString("type", true).toLowerCase();
		const rawPlots = interaction.options.getString("plot", true);
		const plots = [
			...new Set(
				rawPlots
					.split(/[\s,]+/)
					.filter(Boolean)
					.map(Number),
			),
		];

		if (plots.some((n) => !Number.isInteger(n) || n < 1)) {
			return interaction.reply({
				content:
					"invalid plots! only input whole numbers separated by spaces or commas.",
				flags: MessageFlags.Ephemeral,
			});
		}

		if (!validateBerry(type)) {
			return interaction.reply({
				content: `${type} is not a valid type of seed. use \`/farm seed\` to see a list`,
				flags: MessageFlags.Ephemeral,
			});
		} else {
			const response = this._plant(
				interaction.user.id,
				type as BerryKey,
				plots,
			);
			return interaction.reply({
				content: response.content,
				flags: response.error ? MessageFlags.Ephemeral : undefined,
			});
		}
	}

	public async messagePlant(message: Message, args: Args) {
		const type = (await args.pickResult("string")).unwrapOr("");
		if (!type || !Number.isNaN(+type))
			return message.reply(
				`provide a berry type followed by the plots to plant them in (/plant binky 1 2 3)`,
			);

		const rawPlots = await args.repeatResult("integer", { minimum: 0 });
		if (rawPlots.isErr())
			return message.reply(
				"invalid plots! after the berry type, only input whole numbers separated by spaces.",
			);

		const plots = [...new Set(rawPlots.unwrap())];
		if (plots.some((p) => !Number.isInteger(p) || p < 1))
			return message.reply(
				"invalid plots! after the berry type, only input whole numbers separated by spaces.",
			);

		if (!validateBerry(type)) {
			return message.reply(
				`${type} is not a valid type of seed. use \`/farm seed\` to see a list`,
			);
		} else {
			return message.reply(
				this._plant(message.author.id, type as BerryKey, plots),
			);
		}
	}

	private _plant(userId: string, berry: BerryKey, plots: number[]) {
		const currentPlots = getPlots(userId);

		const notOwned = plots.filter((p) => p > currentPlots.length);
		if (notOwned.length)
			return {
				content: `you dont have plot${notOwned.length !== 1 ? "s" : ""}: ${notOwned.join(", ")}; you only have ${currentPlots.length} plots!`,
				error: true,
			};

		const occupied = currentPlots.filter(
			(p) => p.berry && plots.includes(p.plotNum),
		);
		if (occupied.length)
			return {
				content: `you already have berries planted in plot${occupied.length !== 1 ? "s" : ""}: ${occupied.map((p) => p.plotNum).join(", ")}!`,
				error: true,
			};

		const result = plantBerries(userId, plots, BERRIES[berry]);
		if (result === null)
			return {
				content: `not enough ${berry} seeds!`,
				error: true,
			};

		return {
			content: `${berry} seed${plots.length !== 1 ? "s" : ""} planted in plot${plots.length !== 1 ? "s" : ""}: ${plots.join(", ")}!\nyou have ${result} ${berry} seed${result !== 1 ? "s" : ""} left over.`,
			error: false,
		};
	}

	public chatInputDig(interaction: ChatInputCommandInteraction) {
		const rawPlots = interaction.options.getString("plot", true);
		const plots = [
			...new Set(
				rawPlots
					.split(/[\s,]+/)
					.filter(Boolean)
					.map(Number),
			),
		];

		if (plots.some((n) => !Number.isInteger(n) || n < 1)) {
			return interaction.reply({
				content:
					"invalid plots! only input whole numbers separated by spaces or commas.",
				flags: MessageFlags.Ephemeral,
			});
		}

		return interaction.reply(this._dig(interaction.user.id, plots));
	}

	public async messageDig(message: Message, args: Args) {
		const rawPlots = await args.repeatResult("integer", { minimum: 0 });
		if (rawPlots.isErr())
			return message.reply(
				"invalid plots! only input whole numbers separated by spaces.",
			);

		const plots = [...new Set(rawPlots.unwrap())];
		if (plots.some((p) => !Number.isInteger(p) || p < 1))
			return message.reply(
				"invalid plots! only input whole numbers separated by spaces.",
			);

		return message.reply(this._dig(message.author.id, plots));
	}

	private _dig(userId: string, plots: number[]) {
		const currentPlots = getPlots(userId);

		const notOwned = plots.filter((p) => p > currentPlots.length);
		if (notOwned.length)
			return {
				content: `you dont have plot${notOwned.length !== 1 ? "s" : ""}: ${notOwned.join(", ")}; you only have ${currentPlots.length} plots!`,
				error: true,
			};

		digBerries(userId, plots);
		return `dug up plots!`;
	}

	public chatInputHarvest(interaction: ChatInputCommandInteraction) {
		const replant = (
			interaction.options.getString("replant", false) || ""
		).toLowerCase();

		const response = _harvest(interaction.user.id, replant === "replant");
		return interaction.reply({
			content: response.content,
			flags: response.error ? MessageFlags.Ephemeral : undefined,
		});
	}

	public async messageHarvest(message: Message, args: Args) {
		const replant = (await args.pickResult("string"))
			.unwrapOr("")
			.toLowerCase();

		return message.reply(_harvest(message.author.id, replant === "replant"));
	}

	public chatInputMill(interaction: ChatInputCommandInteraction) {
		const type = interaction.options.getString("type", true).toLowerCase();
		const amount = interaction.options.getInteger("amount", false) ?? 1;

		if (!validateBerry(type)) {
			return interaction.reply({
				content: `${type} is not a valid type of berry. use \`/farm inventory\` to see what you have`,
				flags: MessageFlags.Ephemeral,
			});
		} else if (amount < 1 || amount % 1) {
			return interaction.reply({
				content: `enter a whole number amount after the berry type`,
				flags: MessageFlags.Ephemeral,
			});
		} else {
			const response = this._mill(
				interaction.user.id,
				type as BerryKey,
				amount || 1,
			);
			return interaction.reply({
				content: response,
				flags: response[0] === "n" ? MessageFlags.Ephemeral : undefined,
			});
		}
	}

	public async messageMill(message: Message, args: Args) {
		const type = (await args.pickResult("string")).unwrapOr(undefined);
		const amount = (await args.pickResult("integer")).unwrapOr(0);

		if (!type) {
			return message.reply(this._listSeed(message.author.id));
		} else if (!validateBerry(type)) {
			return message.reply(
				`${type} is not a valid type of berry. use \`/farm inventory\` to see what you have`,
			);
		} else if (amount < 1 || amount % 1) {
			return message.reply(`enter a whole number amount after the berry type`);
		} else {
			return message.reply(
				this._mill(message.author.id, type as BerryKey, amount),
			);
		}
	}

	private _mill(userId: string, berry: BerryKey, amount: number = 1) {
		const milled = millBerries(userId, BERRIES[berry], amount);

		if (milled === null) {
			return `not enough ${berry} berries!`;
		} else {
			return `you got ${milled.result} ${berry} seed${milled.result === 1 ? "" : "s"}, you now have ${milled.row!.seeds}!`;
		}
	}

	public async chatInputExpand(interaction: ChatInputCommandInteraction) {
		const response = await this._expandEmbed(interaction.user.id);

		return interaction.reply({
			embeds: [response.embed],
			components: response.row ? [response.row] : undefined,
		});
	}

	public async messageExpand(message: Message, args: Args) {
		const buy = (await args.pickResult("string")).unwrapOr("").toLowerCase();

		return message.reply(await this._expand(message.author.id, buy === "buy"));
	}

	private async _expand(userId: string, buy: boolean) {
		if (buy === false) {
			const balance = await getBalance(userId);
			const currentPlots = getPlots(userId);
			const cost = EXPANSION_COST(currentPlots.length);

			const response = [
				`you currently have ${currentPlots.length} plots, next expansion will cost **${cost}₿**`,
			];

			if (balance >= cost)
				response.push(
					`expanding will leave you with **${balance - cost}₿**. use */farm expand buy* to confirm.`,
				);
			else
				response.push(
					`you will need ${cost - balance} more ₿inkycoin to expand.`,
				);

			return {
				content: response.join("\n"),
				error: true,
			};
		} else {
			return _expand(userId);
		}
	}

	private async _expandEmbed(userId: string) {
		const balance = await getBalance(userId);
		const currentPlots = getPlots(userId);
		const cost = EXPANSION_COST(currentPlots.length);
		const affordable = balance >= cost;

		const embed = new EmbedBuilder().setTitle(
			`expansion ${currentPlots.length - 2}`,
		);
		embed.addFields({
			name: ``,
			value: `you currently have ${currentPlots.length} plots, this expansion will cost **${cost}₿**`,
		});

		if (affordable) {
			embed.addFields({
				name: ``,
				value: `expanding will leave you with **${balance - cost}₿**. press the buy button to confirm.`,
			});
		} else {
			embed.addFields({
				name: ``,
				value: `you will need ${cost - balance} more ₿inkycoin to expand.`,
			});
		}

		const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(`farm-expand-buy&${userId}`)
				.setLabel(`buy`)
				.setStyle(ButtonStyle.Primary),
		);

		return affordable ? { embed, row } : { embed };
	}

	public chatInputSell(interaction: ChatInputCommandInteraction) {
		const type = (
			interaction.options.getString("type", true) || ""
		).toLowerCase();
		const amount = interaction.options.getInteger("amount", true);

		if (!validateBerry(type)) {
			return interaction.reply({
				content: `${type} is not a valid type of berry. use \`/farm berry\` to see what you have`,
				flags: MessageFlags.Ephemeral,
			});
		} else if (amount < 1 || amount % 1) {
			return interaction.reply({
				content: `enter a whole number amount after the berry type`,
				flags: MessageFlags.Ephemeral,
			});
		} else if (amount % 5) {
			return interaction.reply({
				content: `sorry, i only buy berries in multiples of fiiiive`,
				flags: MessageFlags.Ephemeral,
			});
		} else {
			const response = this._sell(
				interaction.user.id,
				type as BerryKey,
				amount,
			);
			return interaction.reply({
				content: response,
				flags: response[0] === "n" ? MessageFlags.Ephemeral : undefined,
			});
		}
	}

	public async messageSell(message: Message, args: Args) {
		const type = (await args.pickResult("string")).unwrapOr(undefined);
		const amount = (await args.pickResult("integer")).unwrapOr(0);

		if (!type || !amount) {
			return message.reply(
				`enter a type of berry, followed by the amount to sell`,
			);
		} else if (!validateBerry(type)) {
			return message.reply(
				`${type} is not a valid type of berry. use \`/farm inventory\` to see what you have`,
			);
		} else if (amount < 1 || amount % 1) {
			return message.reply(`only whole number amounts please`);
		} else if (amount % 5) {
			return message.reply(`sorry, i only buy berries in multiples of fiiiive`);
		} else {
			return message.reply(
				this._sell(message.author.id, type as BerryKey, amount),
			);
		}
	}

	private _sell(userId: string, berry: BerryKey, amount: number = 1) {
		const sold = sellBerries(userId, BERRIES[berry], amount);

		if (sold === null) {
			return `not enough ${berry} berries!`;
		} else {
			return `you sold ${amount} ${berry} berr${amount === 1 ? "y" : "ies"} for **${sold.worth}₿**!\nyou now have **${sold.balance}₿**.`;
		}
	}

	public chatInputUpgrade(interaction: ChatInputCommandInteraction) {
		const id = (interaction.options.getString("id", false) || "").toLowerCase();
		const matched = this._matchUpgradeName(id) || "";

		if (!id) {
			return interaction.reply({
				embeds: [this._upgradeListEmbed(interaction.user.id)],
			});
		} else if (!matched) {
			return interaction.reply({
				content: `invalid upgrade id. use: ${Object.values(FarmUpgradeKey)
					.map((s) => `\`${s}\``)
					.join(", ")}`,
				flags: MessageFlags.Ephemeral,
			});
		} else {
			const response = this._upgradeDetailEmbed(interaction.user.id, matched);
			return interaction.reply({
				embeds: [response.embed],
				components: response.row ? [response.row] : undefined,
			});
		}
	}

	public async messageUpgrade(message: Message, args: Args) {
		const id = (await args.pickResult("string")).unwrapOr("").toLowerCase();
		const buy = (await args.pickResult("string")).unwrapOr("").toLowerCase();
		const matched = this._matchUpgradeName(id);

		if (!id) {
			return message.reply(this._listUpgrades(message.author.id));
		} else if (!matched) {
			return message.reply(
				`invalid upgrade id. use: ${Object.values(FarmUpgradeKey)
					.map((s) => `\`${s}\``)
					.join(", ")}`,
			);
		} else {
			return message.reply(
				this._buyUpgrade(message.author.id, matched, buy === "buy"),
			);
		}
	}

	private _listUpgrades(userId: string) {
		const upgrades = getUpgrades(userId);
		const response = [`available upgrades:`, `==================`];

		ORDERED_UPGRADES().forEach((upgrade) => {
			const u = upgrades.find((row) => row.upgradeId === upgrade.name) ?? {
				level: 0,
			};
			const cost = upgrade.cost(u.level);

			response.push(
				`${this._formatUpgradeId(upgrade.name)} (level ${u.level}${upgrade.maxlevel ? `/${upgrade.maxlevel}` : ""}) - costs ${cost} ${upgrade.berry} berr${cost === 1 ? "y" : "ies"}`,
			);
			response.push(`*${upgrade.description(u.level)}*`, `==================`);
		});

		return response.join("\n");
	}

	private _upgradeListEmbed(userId: string) {
		const upgrades = getUpgrades(userId);
		const embed = new EmbedBuilder().setTitle("available upgrades:");

		ORDERED_UPGRADES().forEach((upgrade) => {
			const u = upgrades.find((row) => row.upgradeId === upgrade.name) ?? {
				level: 0,
			};
			const cost = upgrade.cost(u.level);

			embed.addFields({
				name: `${this._formatUpgradeId(upgrade.name)} (level ${u.level}${upgrade.maxlevel ? `/${upgrade.maxlevel}` : ""}) - costs ${cost} ${upgrade.berry} berr${cost === 1 ? "y" : "ies"}`,
				value: `${upgrade.description(u.level)}`,
			});
		});

		return embed;
	}

	private _upgradeDetailEmbed(userId: string, upgrade: FarmUpgradeKey) {
		const upg = FARM_UPGRADES[upgrade];
		const level = getUpgradeLevel(userId, upgrade);
		const cost = upg.cost(level);
		const berries = getInventory(userId).find(
			(row) => row.berryId === upg.berry,
		)!.berries;

		const embed = new EmbedBuilder().setTitle(this._formatUpgradeId(upgrade));
		embed.addFields({
			name: `level ${level}${upg.maxlevel ? `/${upg.maxlevel}` : ""} - ${upg.description(level)}`,
			value: `this upgrade will cost ${cost} ${upg.berry} berr${cost === 1 ? "y" : "ies"}, you have ${berries}.`,
		});

		const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
			new ButtonBuilder()
				.setCustomId(`farm-upgrade-buy&${userId}&${upgrade}`)
				.setLabel(`buy`)
				.setStyle(ButtonStyle.Primary),
		);

		if (berries >= cost) {
			return { embed, row };
		} else {
			return { embed };
		}
	}

	private _buyUpgrade(
		userId: string,
		upgrade: FarmUpgradeKey,
		buy: boolean = true,
	) {
		const upg = FARM_UPGRADES[upgrade];
		const level = getUpgradeLevel(userId, upgrade);
		const cost = upg.cost(level);
		const berries = getInventory(userId).find(
			(row) => row.berryId === upg.berry,
		)!.berries;

		if (cost > berries)
			return `this upgrade costs ${cost} ${upg.berry} berr${cost === 1 ? "y" : "ies"}, you only have ${berries}!`;

		if (!buy)
			return [
				`${this._formatUpgradeId(upgrade)} (level ${level}${upg.maxlevel ? `/${upg.maxlevel}` : ""}) - ${upg.description(level)}`,
				`this upgrade will cost ${cost} ${upg.berry} berr${cost === 1 ? "y" : "ies"}, you have ${berries}.`,
				`use \`/farm upgrade ${upgrade} buy\` to confirm purchase.`,
			].join("\n");

		const remaining = buyUpgrade(userId, upgrade);
		if (remaining === null)
			return `not enough ${upg.berry} berries to purchase this upgrade.`;

		return [
			`you bought ${this._formatUpgradeId(upgrade)}, its now at level ${level + 1}!`,
			`you have ${remaining} remaining ${upg.berry} berr${remaining === 1 ? "y" : "ies"}.`,
		].join("\n");
	}

	// HELPERS
	private async _buildHelpResponse(subcommand: string | null) {
		if (!subcommand) {
			return [
				`**welcome to the binky farm**`,
				`grow berries, expand, and earn vast fortunes!\n`,
				`subcommands (farm help [subcommand] to learn more):`,
				`tutorial - tells you how to get started!`, // done and done
				`inventory - list your current possessions`, // done and done
				`plots - gives the state of each of your plots`, // done and done
				`seed (type) (amount) - buy seeds with ₿`, // done and done
				`plant [type] [plot] (plots...) - plant seeds`, // done and done
				`water - water your plots`, // done and done
				`harvest (replant) - harvest your available berries`, // done
				`dig [plot] (plots...) - dig up plant`, // done
				`mill [type] (amount) - turn a berry into seed(s)`, // done
				`sell [type] (amount) - sell berries for ₿ (only in multiples of 5)`, // done
				`upgrade (name) (buy) - list upgrades, and buy them with berries`, // done
				`expand (buy) - buy more plots with ₿`, // done
			].join(`\n`);
		}

		if (subcommand === "tutorial") {
			return `**/farm tutorial**\nyou need help with this?`;
		}

		if (subcommand === "inventory") {
			return `**/farm inventory**\nthis ones pretty easy to figure out honestly`;
		}

		if (subcommand === "plots") {
			return [
				`**/farm plots**`,
				`this command will display the following for each plot:`,
				`- what is planted there`,
				`- how long until its ready to harvest`,
				`- how long the plot will stay watered`,
				`it will also display the cost of the next expansion`,
			].join(`\n`);
		}

		if (subcommand === "seed") {
			return [
				`**/farm seed (type) (amount)**`,
				`without additional parameters, this command will list the available seeds`,
				`with a seed type provided, this command will purchase one`,
				`with an amount provided, it will purchase that amount`,
			].join(`\n`);
		}

		if (subcommand === "plant") {
			return [
				`**/farm plant [type] [plot] (additional plots...)**`,
				`requires a berry type and at least one plot`,
				`plants a seed of the given type in each provided plot`,
				`call with multiple plots like /farm plant binky 1 2 3`,
			].join(`\n`);
		}

		if (subcommand === "water") {
			const wateringDuration = 10;

			return [
				`**/farm water**`,
				`this command will water all of your plots`,
				`berry growth is paused when their plot is not watered`,
				`watering currently lasts for ${wateringDuration} minutes`,
			].join(`\n`);
		}

		if (subcommand === "harvest") {
			const berries = 1;
			const bonus = berries % 1;

			const sentences = [
				`**/farm harvest (replant)**`,
				`harvests all berries that are currently ready`,
				`if the word 'replant' is given with the command,`,
				`any berries harvested will be replanted, if you have seeds`,
				`you will get ${berries | 0} berr${berries >= 2 ? "ies" : "y"} per harvested plant${bonus ? "," : ""}`,
			];

			if (bonus)
				sentences.push(`with a ${bonus * 100}% chance for an extra berry`);

			return sentences.join(`\n`);
		}

		if (subcommand === "dig") {
			return [
				`**/farm dig [plot] (additional plots...)**`,
				`digs up a planted berry in a given plot/plots`,
				`call with multiple plots like /farm dig 1 2 3`,
			].join(`\n`);
		}

		if (subcommand === "mill") {
			const seeds = 1;
			const bonus = seeds % 1;

			const sentences = [
				`**/farm mill [type] (amount)**`,
				`mills berries into seeds`,
				`when called without an amount, mills 1`,
				`get ${seeds | 0} seed${seeds >= 2 ? "s" : ""} for every berry milled${bonus ? "," : ""}`,
			];

			if (bonus)
				sentences.push(`with a ${bonus * 100}% chance for an extra seed`);

			return sentences.join(`\n`);
		}

		if (subcommand === "sell") {
			return [
				`**/farm sell (type) (amount)**`,
				`NOTE: inky will only buy berries in multiples of *five*!`,
				`without a berry type provided, lists all berry sell prices`,
				`providing a type and no amount will attempt to sell five berries`,
				`providing an amount will attempt to sell that many berries (unless its not in fives...)`,
			].join(`\n`);
		}

		if (subcommand === "upgrade") {
			return [
				`**/farm upgrade (name) (buy)**`,
				`without a name provided, lists available upgrades`,
				`providing a name gives information on the upgrade`,
				`putting the word 'buy' after name will buy a level of the upgrade`,
			].join(`\n`);
		}

		if (subcommand === "expand") {
			return [
				`**/farm expand (buy)**`,
				`without the word 'buy', gives the cost of the next expansion`,
				`providing a name will expand your farm, giving you another plot`,
			].join(`\n`);
		}

		return `unrecognized command!\nrun just **/farm help** for a list of commands`;
	}

	private _formatTime(timeInMs: number) {
		const SECOND = 1e3;
		const MINUTE = SECOND * 60;
		const HOUR = MINUTE * 60;
		const DAY = HOUR * 24;

		let time = Math.floor(timeInMs - (timeInMs % SECOND));
		const seconds = (time / SECOND) % 60;
		time -= seconds * SECOND;
		const minutes = (time / MINUTE) % 60;
		time -= minutes * SECOND * MINUTE;
		const hours = (time / HOUR) % 24;
		time -= hours * SECOND * MINUTE * HOUR;
		const days = time / DAY;

		const _s = `${seconds}s`;
		const _m = `${minutes}m`;
		const _h = `${hours}h`;
		const _d = `${days}d`;

		if (timeInMs < SECOND) return `less than a second`;
		if (timeInMs < MINUTE) return _s;
		if (timeInMs < HOUR) {
			if (seconds) return `${_m}, ${_s}`;
			return _m;
		}
		if (timeInMs < DAY) {
			if (minutes) return `${_h}, ${_m}`;
			return _h;
		}
		if (hours) return `${_d}, ${_h}`;
		return _d;
	}

	private _matchUpgradeName(upgradeName: string) {
		return Object.values(FarmUpgradeKey).find(
			(s) =>
				s.replaceAll(/[ -_]/g, "").toLocaleLowerCase() ===
				upgradeName.replaceAll(/[ -_]/g, "").toLocaleLowerCase(),
		);
	}

	private _formatUpgradeId(upgradeId: string) {
		return `**${upgradeId.replaceAll("_", " ")}**`;
	}
}
