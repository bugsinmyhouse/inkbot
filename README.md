# inkbot

## setup

### development

needs [bun](https://bun.sh)

```sh
bun install
cp .env.example .env # then edit and set variables
bun run db migrate
bun run start
```

### production

needs docker

```sh
cp docker/.env.prod.example docker/.env.prod  # then edit and set variables
./docker/prod.sh deploy
```

`deploy` pulls, builds the image, runs migrations and restarts the bot.

other commands: `./docker/prod.sh logs`, `backup`, `restore <file>`.
