import type {
	ApplicationCommandRegistry,
	Args,
	Awaitable,
} from "@sapphire/framework";
import { Subcommand } from "@sapphire/plugin-subcommands";
import {
	type ChatInputCommandInteraction,
	InteractionContextType,
	type Message,
} from "discord.js";

export const EXPANSION_COST = (ownedPlots: number) => 4 ** (ownedPlots - 1) * 5;

export enum BerryKey {
	BINKY = "binky",
	GOOGIS = "googis",
	SNUDGE = "snudge",
}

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

export class CoinCommand extends Subcommand {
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
							.addUserOption((option) => {
								return option
									.setName("command")
									.setDescription("which command to learn about");
							});
					});
				// .addSubcommand((command) => {
				// 	return command
				// 		.setName("seed")
				// 		.setDescription("buy seeds")
				// 		.addStringOption((option) => {
				// 			return option
				// 				.setName("type")
				// 				.setDescription("type of seed")
				// 				.setChoices(...Object.keys(BERRIES).map(b => {return {name: b, value: b}}))
				// 		})
				// 		.addIntegerOption((option) => {
				// 			return option
				// 				.setName("amount")
				// 				.setDescription("amount to buy")
				// 				.setMinValue(1);
				// 		});
				// })
				// .addSubcommand((command) => {
				// 	return command
				// 		.setName("water")
				// 		.setDescription(`water your farm`);
				// })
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
		return interaction.reply(await this._buildHelpResponse(subcommand));
	}

	public async messageHelp(message: Message, args: Args) {
		const subcommand = (await args.pickResult("string")).unwrapOr(null);
		return message.reply(await this._buildHelpResponse(subcommand));
	}

	public chatInputTutorial(interaction: ChatInputCommandInteraction) {
		return interaction.reply(TUTORIAL);
	}

	public messageTutorial(message: Message) {
		return message.reply(TUTORIAL);
	}

	public async _buildHelpResponse(subcommand: string | null) {
		if (!subcommand) {
			return [
				`**welcome to the binky farm**`,
				`grow berries, expand, and earn vast fortunes!\n`,
				`subcommands (farm help [subcommand] to learn more):`,
				`tutorial - tells you how to get started!`, // done and done
				`inventory - list your current possessions`, // done
				`plots - gives the state of each of your plots`, // done
				`seed (type) (amount) - buy seeds with ₿`, // done
				`plant [type] [plot] (plots...) - plant seeds`, // done
				`water - water your plots`, // done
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
}
