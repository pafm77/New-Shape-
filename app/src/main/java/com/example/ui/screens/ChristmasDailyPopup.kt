package com.example.ui.screens

import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AcUnit
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CardGiftcard
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.example.data.model.ClientRecord
import com.example.ui.components.StatusPill
import com.example.ui.theme.*
import java.util.Calendar
import java.util.Locale

private data class DailyFestiveEntry(
    val title: String,
    val message: String,
    val challenge: String,
    val ctaLabel: String = "Bora treinar! 💪"
)

private val DECEMBER_DAILY_MESSAGES: Map<Int, DailyFestiveEntry> = mapOf(
    1 to DailyFestiveEntry(
        title = "Bem-vindo a Dezembro",
        message = "Começou o mês mais mágico do ano! Mantém o foco nos teus treinos para fechares o ano na tua melhor forma.",
        challenge = "Planeia já os dias em que vais treinar esta semana."
    ),
    2 to DailyFestiveEntry(
        title = "Consistência de Ouro",
        message = "No New Shape o melhor presente de Natal é cuidar da tua saúde todos os dias. Vamos a mais um passo!",
        challenge = "Bebe pelo menos 2 litros de água ao longo do dia de hoje."
    ),
    3 to DailyFestiveEntry(
        title = "Energia de Inverno",
        message = "O frio lá fora não abranda quem tem objetivos claros cá dentro. Cada treino conta a dobrar em dezembro!",
        challenge = "Faz 10 minutos de alongamentos ou mobilidade hoje."
    ),
    4 to DailyFestiveEntry(
        title = "Ritmo Certo",
        message = "Pequenas vitórias diárias criam grandes resultados. Continua firme na tua rotina de treinos!",
        challenge = "Inclui uma boa fonte de proteína em todas as refeições principais."
    ),
    5 to DailyFestiveEntry(
        title = "Força e Equilíbrio",
        message = "Treinar bem esta semana é o segredo para aproveitar os jantares de Natal com leveza e sem culpas.",
        challenge = "Dorme pelo menos 7 a 8 horas esta noite para recuperar em pleno."
    ),
    6 to DailyFestiveEntry(
        title = "Fim de Semana Ativo",
        message = "Mesmo nos dias mais calmos, o teu corpo agradece movimento. Mantém a chama acesa!",
        challenge = "Faz uma caminhada de 20 a 30 minutos ao ar livre."
    ),
    7 to DailyFestiveEntry(
        title = "Prepara a Nova Semana",
        message = "Domingo é dia de recarregar energias e garantir os teus horários no New Shape para a semana que vem.",
        challenge = "Confirma ou marca já os teus treinos da próxima semana."
    ),
    8 to DailyFestiveEntry(
        title = "Feriado com Foco",
        message = "Aproveita o dia para descansar a mente e cuidar de ti. A constância vence sempre a perfeição!",
        challenge = "Evita o telemóvel nos 30 minutos antes de dormir."
    ),
    9 to DailyFestiveEntry(
        title = "Mais Forte a Cada Dia",
        message = "Cada repetição que fazes agora é um investimento direto na tua energia para as festas.",
        challenge = "No teu próximo treino, regista as cargas na app para acompanhar a evolução."
    ),
    10 to DailyFestiveEntry(
        title = "Espírito New Shape",
        message = "Faltam 15 dias para o Natal! Mantém o compromisso contigo mesmo — já percorreste um ótimo caminho.",
        challenge = "Faz 15 agachamentos lentos e controlados ou 1 minuto de prancha hoje."
    ),
    11 to DailyFestiveEntry(
        title = "Aquece o Motor",
        message = "Nos dias frios o mais difícil é começar — depois dos primeiros 5 minutos a motivação aparece!",
        challenge = "Dedica 5 minutos extra ao aquecimento e mobilidade dos ombros e ancas."
    ),
    12 to DailyFestiveEntry(
        title = "Sem Desculpas",
        message = "Dezembro não é mês de parar, é mês de provar que o teu hábito já faz parte de quem és.",
        challenge = "Troca um snack processado por fruta ou frutos secos naturais hoje."
    ),
    13 to DailyFestiveEntry(
        title = "Balanço Positivo",
        message = "Olha para trás e valoriza todos os treinos que já concluíste este ano. Orgulho no processo!",
        challenge = "Atinge pelo menos 8.000 passos ao longo do dia."
    ),
    14 to DailyFestiveEntry(
        title = "Semana de Natal à Vista",
        message = "Organiza já os teus horários desta semana para não deixares escapar nenhum treino antes das festas.",
        challenge = "Verifica a tua agenda na app e garante os teus treinos marcados."
    ),
    15 to DailyFestiveEntry(
        title = "Contagem Decrescente",
        message = "Faltam 10 dias para o Natal! Cada sessão esta semana vai deixar-te com ainda mais disposição.",
        challenge = "Bebe um copo grande de água logo ao acordar e antes de cada refeição."
    ),
    16 to DailyFestiveEntry(
        title = "Foco Total",
        message = "A magia do Natal combina na perfeição com um treino bem feito. Dá o teu melhor hoje!",
        challenge = "Concentra-te na técnica e na respiração em cada série do teu treino."
    ),
    17 to DailyFestiveEntry(
        title = "O Teu Melhor Presente",
        message = "Entre compras e preparativos, reserva uma hora só para ti. O teu corpo e a tua mente agradecem!",
        challenge = "Faz 10 minutos de mobilidade da coluna e alongamentos ao fim do dia."
    ),
    18 to DailyFestiveEntry(
        title = "Rabanadas sem Culpa",
        message = "As rabanadas podem esperar — o teu treino de hoje é o melhor presente que podes dar a ti mesmo!",
        challenge = "Bebe 2 litros de água hoje e evita bebidas açucaradas."
    ),
    19 to DailyFestiveEntry(
        title = "Brilho de Consistência",
        message = "Faltam apenas 6 dias para o Natal! Mantém o ritmo esta semana e aproveita a consoada com energia.",
        challenge = "Dá o teu melhor no treino de hoje e traz boa disposição ao estúdio."
    ),
    20 to DailyFestiveEntry(
        title = "Espírito de Equipa",
        message = "No New Shape o verdadeiro espírito de Natal é a consistência e a boa energia. Vamos a mais um treino?",
        challenge = "Faz uma caminhada de 25 minutos ou 15 minutos de alongamentos."
    ),
    21 to DailyFestiveEntry(
        title = "Frio lá Fora, Foco cá Dentro",
        message = "Chegou o inverno! A melhor forma de aquecer é mexer o corpo e manter os treinos em dia.",
        challenge = "Marca já os teus treinos da semana natalícia na app."
    ),
    22 to DailyFestiveEntry(
        title = "Últimos Treinos Antes do Natal",
        message = "Faltam apenas 3 dias! Um treino forte hoje garante sensação de dever cumprido para toda a semana.",
        challenge = "Adiciona 1 porção extra de legumes ao almoço e ao jantar."
    ),
    23 to DailyFestiveEntry(
        title = "Quase na Consoada",
        message = "Amanhã é noite de família e celebração! Aproveita hoje para libertar o stress com um ótimo treino.",
        challenge = "Desacelera durante 10 minutos hoje: respira fundo e alonga o corpo todo."
    ),
    24 to DailyFestiveEntry(
        title = "Véspera de Natal ✨",
        message = "Obrigado por fazeres parte da família New Shape ao longo deste ano. Desejamos-te uma Consoada cheia de luz, saúde e alegria!",
        challenge = "Aproveita cada momento com quem mais gostas — sem culpas e com um grande sorriso!",
        ctaLabel = "Obrigado, Boas Festas! 🎄"
    ),
    25 to DailyFestiveEntry(
        title = "Feliz Natal! 🎄",
        message = "Que este Natal traga saúde, paz, energia e momentos inesquecíveis junto dos teus. Em breve voltamos aos treinos mais fortes do que nunca!",
        challenge = "Dá um passeio digestivo em família e desfruta em pleno do dia de Natal.",
        ctaLabel = "Obrigado, Feliz Natal! ✨"
    ),
    26 to DailyFestiveEntry(
        title = "Voltar ao Movimento",
        message = "Depois da consoada, um pouco de movimento sabe sempre bem! Não precisas de compensar nada — só retomar o ritmo.",
        challenge = "Bebe bastante água hoje e faz uma caminhada leve de 20 minutos."
    ),
    27 to DailyFestiveEntry(
        title = "Reta Final do Ano",
        message = "Faltam poucos dias para fechar o ano. Mantém-te ativo para entrares no novo ano já em velocidade cruzeiro!",
        challenge = "Faz 10 minutos de mobilidade ou marca o teu próximo treino no New Shape."
    ),
    28 to DailyFestiveEntry(
        title = "Prepara a Última Semana",
        message = "Último domingo do ano! Aproveita para organizar os teus horários e fechar dezembro com chave de ouro.",
        challenge = "Define já os teus treinos da próxima semana na aba Agenda."
    ),
    29 to DailyFestiveEntry(
        title = "Energia Renovada",
        message = "Não esperes por janeiro para começar! Cada treino feito agora já é o primeiro passo das metas do próximo ano.",
        challenge = "Inclui água, proteína e legumes nas refeições de hoje."
    ),
    30 to DailyFestiveEntry(
        title = "Penúltimo Dia do Ano",
        message = "Orgulha-te de cada gota de suor e de cada dia em que apareceste mesmo sem vontade. Que ano incrível!",
        challenge = "Escreve 1 objetivo de treino claro que queres conquistar no novo ano."
    ),
    31 to DailyFestiveEntry(
        title = "Bom Ano Novo! 🥂",
        message = "Último dia do ano! Obrigado pela confiança e dedicação no New Shape. Que o novo ano traga ainda mais saúde, força e conquistas!",
        challenge = "Celebra as tuas vitórias deste ano e entra no novo ano cheio de energia!",
        ctaLabel = "Bom Ano Novo! ✨"
    )
)

private const val PREFS_NAME = "newshape_festive_prefs"
private const val KEY_PREFIX = "christmas_popup_seen_"

private fun getChristmasCountdownBadge(day: Int, year: Int): String {
    return when {
        day < 24 -> {
            val remaining = 25 - day
            if (remaining == 1) "Especial de Natal · Falta 1 dia"
            else "Especial de Natal · Faltam $remaining dias"
        }
        day == 24 -> "Véspera de Natal · New Shape"
        day == 25 -> "Feliz Natal · New Shape"
        day < 31 -> "Reta Final de $year · New Shape"
        else -> "Adeus $year · Olá ${year + 1}"
    }
}

@Composable
fun ChristmasDailyPopupDialog(
    client: ClientRecord,
    blocked: Boolean = false
) {
    val context = LocalContext.current
    val cal = remember { Calendar.getInstance() }
    val year = cal.get(Calendar.YEAR)
    val month = cal.get(Calendar.MONTH) + 1 // 1..12
    val day = cal.get(Calendar.DAY_OF_MONTH)
    val todayIso = remember(year, month, day) {
        String.format(Locale.US, "%04d-%02d-%02d", year, month, day)
    }

    val isDecember = month == 12 && day in 1..31
    if (!isDecember || blocked) return

    val prefs = remember(context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }
    val prefKey = "$KEY_PREFIX${client.id}"
    var dismissedToday by remember(prefKey, todayIso) {
        mutableStateOf(prefs.getString(prefKey, null) == todayIso)
    }

    if (dismissedToday) return

    val entry = DECEMBER_DAILY_MESSAGES[day] ?: DECEMBER_DAILY_MESSAGES.getValue(25)
    val firstName = client.name.trim().split(" ").firstOrNull().orEmpty().ifBlank { client.name }
    val badge = getChristmasCountdownBadge(day, year)

    val handleDismiss = {
        prefs.edit().putString(prefKey, todayIso).apply()
        dismissedToday = true
    }

    Dialog(
        onDismissRequest = handleDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false)
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp),
            contentAlignment = Alignment.Center
        ) {
            Surface(
                shape = RoundedCornerShape(26.dp),
                color = CharcoalSurface,
                border = BorderStroke(1.5.dp, NewShapeGold.copy(alpha = 0.65f)),
                tonalElevation = 10.dp,
                shadowElevation = 20.dp,
                modifier = Modifier
                    .fillMaxWidth()
                    .widthIn(max = 440.dp)
                    .testTag("christmas_daily_popup")
            ) {
                Box(
                    modifier = Modifier
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(
                                    NewShapeGoldMuted.copy(alpha = 0.55f),
                                    CharcoalSurface,
                                    ObsidianBg
                                )
                            )
                        )
                ) {
                    // Subtle golden festive snowlight dots
                    Canvas(modifier = Modifier.matchParentSize()) {
                        val particles = listOf(
                            Triple(0.12f, 0.10f, 3.5f),
                            Triple(0.84f, 0.14f, 4.5f),
                            Triple(0.22f, 0.28f, 2.5f),
                            Triple(0.76f, 0.30f, 3.0f),
                            Triple(0.90f, 0.72f, 4.0f),
                            Triple(0.10f, 0.78f, 3.0f),
                            Triple(0.48f, 0.06f, 2.5f)
                        )
                        particles.forEach { (fx, fy, r) ->
                            drawCircle(
                                color = NewShapeGoldBright.copy(alpha = 0.22f),
                                radius = r.dp.toPx(),
                                center = Offset(size.width * fx, size.height * fy)
                            )
                        }
                    }

                    IconButton(
                        onClick = handleDismiss,
                        modifier = Modifier
                            .align(Alignment.TopEnd)
                            .padding(8.dp)
                            .testTag("christmas_popup_close_btn")
                    ) {
                        Surface(
                            shape = CircleShape,
                            color = ElevatedCharcoal.copy(alpha = 0.85f),
                            border = BorderStroke(1.dp, HairlineBorder),
                            modifier = Modifier.size(34.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    Icons.Default.Close,
                                    contentDescription = "Fechar mensagem de Natal",
                                    tint = TextSecondaryDark,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                        }
                    }

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 22.dp, vertical = 24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Surface(
                            shape = RoundedCornerShape(18.dp),
                            color = NewShapeGoldMuted,
                            border = BorderStroke(1.2.dp, NewShapeGold.copy(alpha = 0.65f)),
                            modifier = Modifier.size(62.dp)
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = when (day) {
                                        24, 25 -> Icons.Default.CardGiftcard
                                        31 -> Icons.Default.AutoAwesome
                                        else -> Icons.Default.AcUnit
                                    },
                                    contentDescription = "Especial de Natal New Shape",
                                    tint = NewShapeGoldBright,
                                    modifier = Modifier.size(30.dp)
                                )
                            }
                        }

                        StatusPill(
                            text = badge,
                            textColor = NewShapeGoldBright,
                            containerColor = NewShapeGoldMuted
                        )

                        Text(
                            text = "OLÁ, ${firstName.uppercase()}!",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.ExtraBold,
                            letterSpacing = 1.4.sp,
                            color = NewShapeGold
                        )

                        Text(
                            text = entry.title,
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.ExtraBold,
                            color = TextPrimaryDark,
                            textAlign = TextAlign.Center
                        )

                        Text(
                            text = entry.message,
                            style = MaterialTheme.typography.bodyMedium,
                            color = TextPrimaryDark.copy(alpha = 0.9f),
                            textAlign = TextAlign.Center
                        )

                        // Option 2: Daily Mini-Challenge Card
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = ElevatedCharcoal.copy(alpha = 0.9f),
                            border = BorderStroke(1.dp, NewShapeGold.copy(alpha = 0.4f)),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(8.dp),
                                        color = NewShapeGoldMuted,
                                        modifier = Modifier.size(26.dp)
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(
                                                imageVector = if (day % 2 == 0) Icons.Default.Flag else Icons.Default.LocalFireDepartment,
                                                contentDescription = null,
                                                tint = NewShapeGoldBright,
                                                modifier = Modifier.size(15.dp)
                                            )
                                        }
                                    }
                                    Text(
                                        text = "DESAFIO DE HOJE · DIA $day",
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.ExtraBold,
                                        letterSpacing = 0.8.sp,
                                        color = NewShapeGoldBright
                                    )
                                }
                                Text(
                                    text = entry.challenge,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = FontWeight.Medium,
                                    color = TextPrimaryDark
                                )
                            }
                        }

                        Button(
                            onClick = handleDismiss,
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 50.dp)
                                .testTag("christmas_popup_cta_btn"),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = NewShapeGold,
                                contentColor = TextOnGold
                            ),
                            shape = RoundedCornerShape(14.dp)
                        ) {
                            Text(
                                text = entry.ctaLabel,
                                fontWeight = FontWeight.ExtraBold
                            )
                        }

                        Text(
                            text = "Nova mensagem e desafio todos os dias até 31 de dezembro ✨",
                            style = MaterialTheme.typography.labelSmall,
                            color = TextSecondaryDark,
                            textAlign = TextAlign.Center
                        )
                    }
                }
            }
        }
    }
}
