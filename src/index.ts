import { Events, LogLevel, SapphireClient } from "@sapphire/framework";
import {
	ButtonInteraction,
	GatewayIntentBits,
	MessageFlags,
	Partials,
} from "discord.js";

import { DEFAULT_PREFIX, getGuildSettings } from "~actions/guildSettings";
import env from "~env";

import "@sapphire/plugin-hmr/register";
import "@sapphire/plugin-subcommands/register";
import {
	_buyUpgrade,
	_expand,
	_harvest,
	_water,
	type FarmUpgradeKey,
} from "~commands/farm/farm";

const client = new SapphireClient({
	defaultPrefix: DEFAULT_PREFIX,
	fetchPrefix: async (message) => {
		if (!message.guildId) return DEFAULT_PREFIX;
		const settings = await getGuildSettings(message.guildId);
		return settings?.prefix ?? DEFAULT_PREFIX;
	},
	allowedMentions: {
		parse: [],
	},
	hmr: {
		enabled: env.NODE_ENV === "development",
	},
	intents: [
		GatewayIntentBits.DirectMessages,
		GatewayIntentBits.Guilds,
		GatewayIntentBits.GuildExpressions,
		GatewayIntentBits.GuildMessages,
		GatewayIntentBits.GuildMessageReactions,
		GatewayIntentBits.MessageContent,
	],
	loadMessageCommandListeners: true,
	partials: [
		Partials.Channel,
		Partials.Message,
		Partials.Reaction,
		Partials.User,
	],
	logger: {
		level: env.NODE_ENV === "development" ? LogLevel.Debug : LogLevel.Info,
	},
});

const handleButtonEvent = async (interaction: ButtonInteraction) => {
	const [id, userId, ancillaryId] = interaction.customId.split("&");

	// non-user guarded buttons above this
	if (interaction.user.id !== userId)
		return interaction.reply({
			content: "get your own button!!!",
			flags: MessageFlags.Ephemeral,
		});
	// user guarded buttons below this

	if (id === "farm-water") {
		return interaction.reply({
			content: _water(userId),
			flags: MessageFlags.Ephemeral,
		});
	}

	if (id === "farm-harvest") {
		const harvested = _harvest(userId, false);
		return interaction.reply({
			content: harvested.content,
			flags: harvested.error ? MessageFlags.Ephemeral : undefined,
		});
	}

	if (id === "farm-harvest-replant") {
		const harvested = _harvest(userId, true);
		return interaction.reply({
			content: harvested.content,
			flags: harvested.error ? MessageFlags.Ephemeral : undefined,
		});
	}

	if (id === "farm-expand-buy") {
		const response = await _expand(userId);

		if (!response.error) interaction.message.delete();

		return interaction.reply({
			content: response.content,
			flags: response.error ? MessageFlags.Ephemeral : undefined,
		});
	}

	if (id === "farm-upgrade-buy") {
		const response = await _buyUpgrade(userId, ancillaryId as FarmUpgradeKey);
		const success = !(
			response.includes("you only have") || response.includes("not enough")
		);

		if (success) interaction.message.delete();

		return interaction.reply({
			content: response,
			flags: !success ? MessageFlags.Ephemeral : undefined,
		});
	}

	return;
};

client.on(Events.InteractionCreate, async (interaction) => {
	if (interaction.isButton() && interaction instanceof ButtonInteraction)
		return handleButtonEvent(interaction);
	return;
});

client.login(env.TOKEN);
