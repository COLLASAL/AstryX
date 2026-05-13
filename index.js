require('dotenv').config();

const fs = require('fs');
const axios = require('axios');
const express = require('express');

const {
    Client,
    GatewayIntentBits
} = require('discord.js');

const {
    joinVoiceChannel,
    createAudioPlayer,
    createAudioResource,
    AudioPlayerStatus,
    entersState,
    VoiceConnectionStatus
} = require('@discordjs/voice');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildVoiceStates
    ]
});

const app = express();

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

const PREFIX = '!';

// ===== GLOBALS =====

let loopMode = false;
let lastSongPath = './song.mp3';

let currentConnection = null;
let currentPlayer = null;

let statusText = 'Idle';

// ===== DISCORD READY =====

client.once('clientReady', () => {

    console.log(`✅ AstryX online as ${client.user.tag}`);
});

// ===== PLAY FUNCTION =====

async function playAudio(messageOrChannel, voiceChannel, url) {

    try {

        statusText = 'Downloading audio...';

        // ===== GOOGLE DRIVE AUTO CONVERT =====

        if (url.includes('drive.google.com')) {

            const match = url.match(/\/d\/(.*?)\//);

            if (!match) {
                return;
            }

            const fileId = match[1];

            url =
                `https://drive.google.com/uc?export=download&id=${fileId}`;

            console.log('🔗 Converted Drive URL:');
            console.log(url);
        }

        // ===== DOWNLOAD =====

        const response = await axios({
            method: 'GET',
            url: url,
            responseType: 'stream'
        });

        const filePath = './song.mp3';

        const writer = fs.createWriteStream(filePath);

        response.data.pipe(writer);

        await new Promise((resolve, reject) => {

            writer.on('finish', resolve);
            writer.on('error', reject);
        });

        console.log('✅ Download complete.');

        lastSongPath = filePath;

        statusText = 'Joining VC...';

        // ===== JOIN VC =====

        const connection = joinVoiceChannel({
            channelId: voiceChannel.id,
            guildId: voiceChannel.guild.id,
            adapterCreator: voiceChannel.guild.voiceAdapterCreator,
            selfDeaf: false
        });

        currentConnection = connection;

        await entersState(
            connection,
            VoiceConnectionStatus.Ready,
            30000
        );

        // ===== PLAYER =====

        const player = createAudioPlayer();

        currentPlayer = player;

        const resource = createAudioResource(filePath);

        player.play(resource);

        connection.subscribe(player);

        statusText = 'Playing music';

        console.log('🎶 Playing audio.');

        // ===== EVENTS =====

        player.on(AudioPlayerStatus.Playing, () => {

            console.log('▶ Audio started.');

            statusText = 'Playing music';
        });

        player.on(AudioPlayerStatus.Idle, () => {

            console.log('⏹ Audio finished.');

            // ===== LOOP =====

            if (loopMode) {

                console.log('🔁 Looping song...');

                const newResource =
                    createAudioResource(lastSongPath);

                player.play(newResource);

                return;
            }

            statusText = 'Idle';

            connection.destroy();

            currentConnection = null;
            currentPlayer = null;

            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
        });

        player.on('error', error => {

            console.log(error);

            statusText = 'Playback error';

            connection.destroy();
        });

    } catch (err) {

        console.log(err);

        statusText = 'Error';
    }
}

// ===== DISCORD COMMANDS =====

client.on('messageCreate', async message => {

    if (message.author.bot) return;
    if (!message.content.startsWith(PREFIX)) return;

    const args = message.content.slice(PREFIX.length).trim().split(/ +/);
    const command = args.shift().toLowerCase();

    // ===== PLAY =====

    if (command === 'play') {

        const url = args[0];

        if (!url) {
            return message.reply('❌ Provide audio link.');
        }

        const vc = message.member.voice.channel;

        if (!vc) {
            return message.reply('❌ Join VC first.');
        }

        message.reply('⬇ Downloading audio...');

        await playAudio(message, vc, url);
    }

    // ===== LOOP =====

    if (command === 'loop') {

        const mode = args[0];

        if (mode === 'on') {

            loopMode = true;

            return message.reply('🔁 Loop enabled.');
        }

        if (mode === 'off') {

            loopMode = false;

            return message.reply('⏹ Loop disabled.');
        }

        return message.reply('❌ Use !loop on/off');
    }

    // ===== STOP =====

    if (command === 'stop') {

        if (currentPlayer) {

            currentPlayer.stop();
        }

        if (currentConnection) {

            currentConnection.destroy();
        }

        currentPlayer = null;
        currentConnection = null;

        statusText = 'Stopped';

        if (fs.existsSync(lastSongPath)) {
            fs.unlinkSync(lastSongPath);
        }

        return message.reply('⏹ Music stopped.');
    }

    // ===== LEAVE =====

    if (command === 'leave') {

        if (currentConnection) {

            currentConnection.destroy();

            currentConnection = null;
            currentPlayer = null;
        }

        statusText = 'Disconnected';

        return message.reply('👋 Left VC.');
    }
});

// ===== DASHBOARD =====

app.get('/', (req, res) => {

    res.send(`

    <html>

    <head>
        <title>AstryX Dashboard</title>

        <style>

            body {
                background: #111;
                color: white;
                font-family: Arial;
                text-align: center;
                padding-top: 40px;
            }

            h1 {
                color: gold;
            }

            input {
                width: 80%;
                padding: 12px;
                border-radius: 10px;
                border: none;
                margin-top: 10px;
            }

            button {
                padding: 12px 20px;
                margin: 10px;
                border: none;
                border-radius: 10px;
                background: gold;
                font-weight: bold;
                cursor: pointer;
            }

            .status {
                margin-top: 20px;
                font-size: 20px;
            }

        </style>
    </head>

    <body>

        <h1>🎵 AstryX Dashboard</h1>

        <div class="status">
            Status: ${statusText}
        </div>

        <form action="/loop-on" method="POST">
            <button>🔁 Loop ON</button>
        </form>

        <form action="/loop-off" method="POST">
            <button>⏹ Loop OFF</button>
        </form>

        <form action="/stop" method="POST">
            <button>🛑 STOP MUSIC</button>
        </form>

    </body>

    </html>

    `);
});

// ===== LOOP ON =====

app.post('/loop-on', (req, res) => {

    loopMode = true;

    res.redirect('/');
});

// ===== LOOP OFF =====

app.post('/loop-off', (req, res) => {

    loopMode = false;

    res.redirect('/');
});

// ===== STOP =====

app.post('/stop', (req, res) => {

    if (currentPlayer) {
        currentPlayer.stop();
    }

    if (currentConnection) {
        currentConnection.destroy();
    }

    currentPlayer = null;
    currentConnection = null;

    statusText = 'Stopped';

    if (fs.existsSync(lastSongPath)) {
        fs.unlinkSync(lastSongPath);
    }

    res.redirect('/');
});

// ===== START WEB SERVER =====

app.listen(3000, () => {

    console.log('🌐 Dashboard running on port 3000');
});

client.login(process.env.TOKEN);
