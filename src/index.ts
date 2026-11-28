import { LogLevel, SapphireClient } from "@sapphire/framework";
import { GatewayIntentBits, Partials } from "discord.js";

import env from "~env";

import "@sapphire/plugin-hmr/register";
import "@sapphire/plugin-subcommands/register";

const client = new SapphireClient({
	allowedMentions: {
		parse: [],
	},
	hmr: {
		enabled: env.NODE_ENV === "development",
	},
	intents: [
		GatewayIntentBits.DirectMessages,
		GatewayIntentBits.Guilds,
		GatewayIntentBits.GuildMessages,
		GatewayIntentBits.GuildMessageReactions,
		GatewayIntentBits.MessageContent,
	],
	loadMessageCommandListeners: true,
	// reactions on uncached (older) messages arrive as partials
	partials: [Partials.Message, Partials.Reaction, Partials.User],
	logger: {
		level: env.NODE_ENV === "development" ? LogLevel.Debug : LogLevel.Info,
	},
});

client.login(env.TOKEN);
