const { 
    Client, 
    GatewayIntentBits, 
    EmbedBuilder, 
    ActionRowBuilder, 
    ButtonBuilder, 
    ButtonStyle, 
    PermissionFlagsBits,
    ChannelType
} = require('discord.js');
const axios = require('axios');
const cron = require('node-cron');
const fs = require('fs');
const path = require('path');

// --- CẤU HÌNH ---
const DISCORD_TOKEN = 'MTUzNjY3ODkyODk5Mzg4MjE3Mg.Glzi93.1HHseofgM4wc2zZPdV4bO6WIo4CMraVsTToYTs'; 
const GEMINI_API_KEY = 'AQ.Ab8RN6K2uMuI41QGvPjT6xW2bNImLL23m50Tm-nFpDF8fMBIRA'; 

const CONFIG_FILE = path.join(__dirname, 'config.json');
const HISTORY_FILE = path.join(__dirname, 'history.json');

const client = new Client({ 
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages
    ] 
});

function getConfig() {
    if (!fs.existsSync(CONFIG_FILE)) {
        fs.writeFileSync(CONFIG_FILE, JSON.stringify({ modChannelId: null, packChannelId: null }, null, 2));
        return { modChannelId: null, packChannelId: null };
    }
    try {
        return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    } catch {
        return { modChannelId: null, packChannelId: null };
    }
}

function saveConfig(newConfig) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(newConfig, null, 2));
}

function getHistory() {
    if (!fs.existsSync(HISTORY_FILE)) {
        fs.writeFileSync(HISTORY_FILE, JSON.stringify([]));
        return [];
    }
    try {
        return JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
    } catch {
        return [];
    }
}

function saveToHistory(projectId) {
    const history = getHistory();
    history.push(projectId);
    if (history.length > 500) history.shift();
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2));
}

async function getRandomFilteredProject(projectType) {
    const history = getHistory();
    let attempts = 0;

    while (attempts < 10) {
        attempts++;
        try {
            const offset = Math.floor(Math.random() * 300);

            const response = await axios.get('https://api.modrinth.com/v2/search', {
                params: {
                    limit: 1,
                    offset: offset,
                    facets: `[["project_type:${projectType}"], ["versions:1.20", "versions:1.20.1", "versions:1.20.4", "versions:1.21"]]`
                },
                headers: { 'User-Agent': 'DiscordBot-MinecraftModDaily/4.0' }
            });

            const hits = response.data.hits;
            if (!hits || hits.length === 0) continue;

            const mod = hits[0];

            if (mod.downloads >= 3000 && !history.includes(mod.project_id)) {
                const fullData = await axios.get(`https://api.modrinth.com/v2/project/${mod.project_id}`, {
                    headers: { 'User-Agent': 'DiscordBot-MinecraftModDaily/4.0' }
                });
                return fullData.data;
            }
        } catch (error) {
            console.error('Lỗi Modrinth API:', error.message);
        }
    }
    return null;
}

// --- GEMINI AI REVIEW VỚI ĐỘ DÀI TỐI THIỂU 5 DÒNG & EMOJI ---
async function generateAIReview(projectData) {
    const isMod = projectData.project_type === 'mod';
    const typeLabel = isMod ? 'MOD' : 'RESOURCE PACK';
    const headerTitle = isMod ? '🧩 MÔ TẢ MOD:' : '🎨 MÔ TẢ RESOURCE PACK:';

    const promptText = `
Bạn là một reviewer game Minecraft chuyên nghiệp. Hãy viết bài giới thiệu về ${typeLabel} sau:

📌 Tên: ${projectData.title}
📌 Mô tả gốc: ${projectData.summary || ''}

Yêu cầu bắt buộc (Tiếng Việt):
1. Độ dài: Đúng hoặc nhiều hơn 5 dòng ngắn.
2. Dùng nhiều emoji sinh động ở đầu mỗi dòng.
3. Bố cục bao gồm:
   - Dòng 1: Giới thiệu tổng quan về ${typeLabel}.
   - Dòng 2 & 3: Chi tiết các tính năng / điểm đặc sắc nhất.
   - Dòng 4: Trải nghiệm thực tế mang lại cho người chơi.
   - Dòng 5: Lời khuyên lý do vì sao nên trải nghiệm ngay.
Không thêm các tiêu đề thừa, chỉ viết đúng nội dung 5 dòng.
`;

    const key = GEMINI_API_KEY.trim();
    const modelsToTry = ['gemini-2.0-flash', 'gemini-1.5-flash'];

    for (const model of modelsToTry) {
        try {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
            const response = await axios.post(
                url,
                { contents: [{ parts: [{ text: promptText }] }] },
                { headers: { 'Content-Type': 'application/json' }, timeout: 6000 }
            );

            if (response.data?.candidates?.[0]?.content?.parts?.[0]?.text) {
                const aiText = response.data.candidates[0].content.parts[0].text;
                return `**${headerTitle}**\n${aiText}`;
            }
        } catch (error) {
            // Thử model tiếp theo
        }
    }

    // DỰ PHÒNG NẾU AI LỖI (5 DÒNG CHUẨN ĐẸP)
    const summary = projectData.summary || 'Mang lại trải nghiệm Minecraft mới mẻ và cực kỳ hấp dẫn.';
    const categories = projectData.categories?.slice(0, 3).join(', ') || 'Minecraft';

    const fallbackText = `**${headerTitle}**
✨ **Tổng quan:** ${summary}
🏷️ **Phân loại:** Thuộc thể loại ${categories} được rất nhiều người chơi ưa chuộng.
⚡ **Điểm nổi bật:** Tối ưu mượt mà, dễ dàng cài đặt và tương thích tốt với nhiều phiên bản.
🎮 **Trải nghiệm:** Giúp nâng tầm lối chơi và mang lại diện mạo mới mẻ cho thế giới của bạn.
🔥 **Đánh giá:** Một ${typeLabel} tuyệt vời mà bạn nhất định không nên bỏ qua!`;

    return fallbackText;
}

async function createPayload(projectData) {
    const url = `https://modrinth.com/${projectData.project_type}/${projectData.slug}`;
    const aiReview = await generateAIReview(projectData);

    const isMod = projectData.project_type === 'mod';
    const typeLabel = isMod ? 'MOD' : 'RESOURCE PACK';

    const embed = new EmbedBuilder()
        .setTitle(`🌟 ${typeLabel} OF THE DAY: ${projectData.title}`)
        .setURL(url)
        .setDescription(aiReview)
        .setColor(isMod ? '#1bd96a' : '#ffaa00')
        .addFields(
            { name: '📥 Lượt tải', value: projectData.downloads.toLocaleString('vi-VN'), inline: true },
            { name: '🏷️ Thể loại', value: projectData.categories ? projectData.categories.slice(0, 3).join(', ') : 'N/A', inline: true },
            { name: '📌 Phân loại', value: typeLabel, inline: true }
        )
        .setFooter({ text: 'Angel Share Mod Daily • Modrinth API' });

    if (projectData.icon_url) embed.setThumbnail(projectData.icon_url);

    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setLabel('Tải ngay trên Modrinth')
            .setStyle(ButtonStyle.Link)
            .setURL(url)
            .setEmoji('📥'),
        
        new ButtonBuilder()
            .setCustomId(`reroll_${projectData.project_type}`)
            .setLabel('Đổi cái khác (Admin)')
            .setStyle(ButtonStyle.Secondary)
            .setEmoji('🔄')
    );

    return { embeds: [embed], components: [row] };
}

async function sendProjectToChannel(channelId, projectType) {
    if (!channelId) return false;
    try {
        const channel = await client.channels.fetch(channelId);
        if (!channel) return false;

        const data = await getRandomFilteredProject(projectType);
        if (!data) return false;

        saveToHistory(data.id);
        const payload = await createPayload(data);
        await channel.send(payload);
        return true;
    } catch (err) {
        console.error(`Lỗi gửi bài cho ${projectType}:`, err);
        return false;
    }
}

client.once('ready', () => {
    console.log(`🤖 Bot đã sẵn sàng: ${client.user.tag}`);

    // HẸN GIỜ: Cứ mỗi 10 phút gửi 1 lần ('*/10 * * * *')
    cron.schedule('*/10 * * * *', async () => {
        const config = getConfig();
        if (config.modChannelId) await sendProjectToChannel(config.modChannelId, 'mod');
        if (config.packChannelId) await sendProjectToChannel(config.packChannelId, 'resourcepack');
    });
});

client.on('interactionCreate', async (interaction) => {
    if (interaction.isChatInputCommand()) {
        const { commandName } = interaction;
        const config = getConfig();

        if (commandName === 'setup_mod') {
            const channel = interaction.options.getChannel('channel');
            if (channel.type !== ChannelType.GuildText) return interaction.reply({ content: '❌ Vui lòng chọn kênh văn bản!', ephemeral: true });
            config.modChannelId = channel.id;
            saveConfig(config);
            return interaction.reply({ content: `✅ Đã chọn kênh <#${channel.id}> để gửi **MOD** tự động mỗi 10 phút!` });
        }

        if (commandName === 'setup_pack') {
            const channel = interaction.options.getChannel('channel');
            if (channel.type !== ChannelType.GuildText) return interaction.reply({ content: '❌ Vui lòng chọn kênh văn bản!', ephemeral: true });
            config.packChannelId = channel.id;
            saveConfig(config);
            return interaction.reply({ content: `✅ Đã chọn kênh <#${channel.id}> để gửi **RESOURCE PACK** tự động mỗi 10 phút!` });
        }

        if (commandName === 'test_mod') {
            await interaction.deferReply();
            const success = await sendProjectToChannel(interaction.channelId, 'mod');
            if (success) await interaction.editReply({ content: '✅ Đã test gửi 1 **MOD** thành công!' });
            else await interaction.editReply({ content: '❌ Không lấy được Mod lúc này, hãy thử lại sau.' });
        }

        if (commandName === 'test_pack') {
            await interaction.deferReply();
            const success = await sendProjectToChannel(interaction.channelId, 'resourcepack');
            if (success) await interaction.editReply({ content: '✅ Đã test gửi 1 **RESOURCE PACK** thành công!' });
            else await interaction.editReply({ content: '❌ Không lấy được Resource Pack lúc này, hãy thử lại sau.' });
        }
    }

    if (interaction.isButton() && interaction.customId.startsWith('reroll_')) {
        const hasPermission = interaction.member.permissions.has(PermissionFlagsBits.ManageMessages);
        if (!hasPermission) return interaction.reply({ content: '❌ Chỉ Admin mới có quyền đổi!', ephemeral: true });

        await interaction.deferUpdate();

        const type = interaction.customId.replace('reroll_', '');
        const newData = await getRandomFilteredProject(type);

        if (!newData) return interaction.followUp({ content: 'Không tìm thấy nội dung mới phù hợp!', ephemeral: true });

        saveToHistory(newData.id);
        const payload = await createPayload(newData);
        await interaction.message.edit(payload);
    }
});

client.login(DISCORD_TOKEN);

