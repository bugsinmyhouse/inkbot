import { LogLevel, SapphireClient } from "@sapphire/framework";
import { GatewayIntentBits, Partials } from "discord.js";

import { DEFAULT_PREFIX, getGuildSettings } from "~actions/guildSettings";
import env from "~env";

import "@sapphire/plugin-hmr/register";
import "@sapphire/plugin-subcommands/register";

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

client.login(env.TOKEN);
