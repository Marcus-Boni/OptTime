/**
 * Offline checks for the Teams app (bot + message extension).
 *
 * Covers the parts that decide what gets written or exposed without needing
 * Teams, a model or the database: the rules parser, the model-merge guard
 * rails, card contracts, the generated app package and request security.
 *
 *   pnpm verify:teams-bot
 */

process.env.DATABASE_URL ??= "postgres://verify:verify@localhost:5432/verify";

import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";

async function main(): Promise<void> {
  const { parseWithRules, mergeWithRules, parseDateText, validateDraftDate } =
    await import("@/lib/teams/bot/intent");
  const {
    buildProposalCard,
    buildLoggedCard,
    buildRequestCard,
    minutesToInput,
  } = await import("@/lib/teams/bot/cards");
  const { buildTeamsManifest, buildTeamsAppPackage } = await import(
    "@/lib/teams/app-package/manifest"
  );
  const { crc32 } = await import("@/lib/teams/app-package/binary");
  const { verifyInboundRequest } = await import("@/lib/teams/bot/auth");
  const { isTrustedServiceUrl } = await import("@/lib/teams/bot/connector");
  const { readInputs } = await import("@/lib/teams/bot/actions");
  const {
    channelCallsToNudge,
    meetingLabel,
    selectMeetingsToNudge,
    nudgeMinutes,
  } = await import("@/lib/teams/meeting-nudges");
  const { matchProjectBySubject } = await import(
    "@/lib/time-assistant/reconstruct"
  );
  const { createSelfSignedCertificate } = await import("@/lib/graph/x509");
  const {
    decryptNotificationContent,
    NotificationDecryptionError,
    verifyValidationTokens,
  } = await import("@/lib/graph/change-notifications");
  const { selectMeetingsToWatch, hashJoinUrl } = await import(
    "@/lib/teams/meeting-watch"
  );
  const { getTeamsNotificationWindow } = await import(
    "@/lib/teams/notification-window"
  );
  const { saveTeamsPreferencesSchema } = await import(
    "@/lib/validations/teams.schema"
  );
  const crypto = await import("node:crypto");

  let passed = 0;
  async function check(
    name: string,
    run: () => void | Promise<void>,
  ): Promise<void> {
    try {
      await run();
      passed++;
      console.log(`  ✓ ${name}`);
    } catch (error) {
      console.error(`  ✗ ${name}`);
      throw error;
    }
  }

  await check("resumo rejeita os quatro horários atrasados observados", () => {
    const previous = process.env.APP_TIMEZONE;
    process.env.APP_TIMEZONE = "America/Sao_Paulo";
    try {
      for (const iso of [
        "2026-11-18T22:58:00-03:00",
        "2026-11-24T01:55:00-03:00",
        "2026-11-27T00:08:00-03:00",
        "2026-12-01T06:31:00-03:00",
      ]) {
        const window = getTeamsNotificationWindow(new Date(iso));
        assert.equal(window.evening, false);
        assert.equal(window.meeting, false);
        assert.equal(window.date, iso.slice(0, 10));
      }
      assert.equal(
        getTeamsNotificationWindow(new Date("2026-12-01T20:29Z")).evening,
        false,
      );
      assert.equal(
        getTeamsNotificationWindow(new Date("2026-12-01T20:30Z")).evening,
        true,
      );
      assert.equal(
        getTeamsNotificationWindow(new Date("2026-12-01T21:59Z")).evening,
        true,
      );
      assert.equal(
        getTeamsNotificationWindow(new Date("2026-12-01T22:00Z")).evening,
        false,
      );
      assert.equal(
        getTeamsNotificationWindow(new Date("2026-12-01T11:00Z")).meeting,
        true,
      );
      assert.equal(
        getTeamsNotificationWindow(new Date("2026-12-02T00:00Z")).meeting,
        false,
      );
      assert.deepEqual(
        getTeamsNotificationWindow(new Date("2026-12-05T20:30Z")),
        {
          date: "2026-12-05",
          evening: false,
          meeting: false,
        },
      );
    } finally {
      if (previous === undefined) delete process.env.APP_TIMEZONE;
      else process.env.APP_TIMEZONE = previous;
    }
  });

  await check(
    "pausar mensagens é independente das preferências individuais",
    () => {
      assert.deepEqual(
        saveTeamsPreferencesSchema.parse({
          teamsAutomaticMessagesEnabled: false,
        }),
        { teamsAutomaticMessagesEnabled: false },
      );
      assert.equal(
        saveTeamsPreferencesSchema.safeParse({
          teamsAutomaticMessagesEnabled: "false",
        }).success,
        false,
      );
    },
  );

  const context = {
    today: "2026-10-06", // a Tuesday
    managerName: "Ana Souza",
    projects: [
      {
        id: "p-int",
        name: "Interno OptSolv",
        code: "OPT-000",
        billable: false,
        clientName: null,
      },
      {
        id: "p-cid",
        name: "Cidade Engenharia",
        code: "CID-001",
        billable: true,
        clientName: null,
      },
      {
        id: "p-por",
        name: "Portal",
        code: "POR-01",
        billable: true,
        clientName: null,
      },
    ],
    recentProjectIds: ["p-cid"],
  };

  console.log("Parser de regras");

  await check(
    "“registre 1 hora de reunião com meu líder” vira rascunho completo",
    () => {
      const draft = parseWithRules(
        "registre 1 hora de reunião com meu líder",
        context,
      );
      assert.equal(draft.durationMinutes, 60);
      assert.equal(draft.date, "2026-10-06");
      assert.equal(draft.description, "Reunião com Ana Souza");
      assert.equal(draft.projectId, "p-cid");
      assert.equal(draft.projectGuessed, true, "projeto veio do histórico");
    },
  );

  await check("prefixo /opt-time, projeto citado e “ontem”", () => {
    const draft = parseWithRules(
      "/opt-time lança 2h30 no projeto Cidade Engenharia ajuste no módulo de obras ontem",
      context,
    );
    assert.equal(draft.durationMinutes, 150);
    assert.equal(draft.date, "2026-10-05");
    assert.equal(draft.projectId, "p-cid");
    assert.equal(draft.projectGuessed, false);
    assert.equal(draft.description, "Ajuste no módulo de obras");
  });

  await check("código do projeto e work item", () => {
    const draft = parseWithRules("1h30 daily CID-001 #4512", context);
    assert.equal(draft.durationMinutes, 90);
    assert.equal(draft.azureWorkItemId, 4512);
    assert.equal(draft.description, "Daily");
  });

  const realWorld = {
    today: "2026-10-06",
    managerName: "Rômulo Louzada",
    recentProjectIds: ["cid", "arc2"],
    projects: [
      ["cid", "Cidade Engenharia - Painel Estratégico", "CIDADE-ENGENH-951E14"],
      ["vix", "SHOPPING VIX - Atendimento Lojista", "SHOPPING-VIX-ATEND"],
      [
        "ape",
        "APERAM - Sequenciamento Otimizado de Tesouras",
        "APERAM-SEQUEN-365DAA",
      ],
      ["arc1", "ARCELOR MITTAL - Antônio", "ARCELOR-MITTA-C7F60A"],
      ["arc2", "ARCELOR MITTAL - Estivagem", "ARCELOR-MITTAL-ESTIV"],
      ["gab", "GAB - Suporte", "GAB-SUPORTE-72FE48"],
      ["vit", "Shopping Vitória", "SHOP-VIT"],
    ].map(([id, name, code]) => ({
      id: id ?? "",
      name: name ?? "",
      code: code ?? "",
      billable: true,
      clientName: null,
    })),
  };

  await check("frases reais do Teams: cliente citado e narrativa", () => {
    const vix = parseWithRules(
      "Tive uma reunião de 2 horas com o Júnio e Pedras sobre projeto shopping vix",
      realWorld,
    );
    assert.equal(vix.projectId, "vix");
    assert.equal(vix.projectGuessed, false);
    assert.equal(vix.description, "Reunião com o Júnio e Pedras");

    const aperam = parseWithRules(
      "registre 2 horas no projeto da aperam, estava fazendo configuração de ambiente",
      realWorld,
    );
    assert.equal(aperam.projectId, "ape");
    assert.equal(aperam.description, "Configuração de ambiente");
  });

  await check(
    "acento ignorado e cliente com vários projetos pede conferência",
    () => {
      const vitoria = parseWithRules(
        "2h no shopping vitoria levantamento de requisitos",
        realWorld,
      );
      assert.equal(vitoria.projectId, "vit");
      assert.equal(vitoria.description, "Levantamento de requisitos");

      const arcelor = parseWithRules(
        "1h na arcelor mittal revisão do plano",
        realWorld,
      );
      assert.equal(arcelor.projectId, "arc2", "o mais usado do cliente");
      assert.equal(arcelor.projectGuessed, true);
    },
  );

  await check(
    "palavra genérica não vira projeto certo nem some do texto",
    () => {
      const draft = parseWithRules("45min de suporte ao cliente", realWorld);
      assert.equal(draft.projectGuessed, true);
      assert.equal(draft.description, "Suporte ao cliente");
    },
  );

  await check("meia hora e dia da semana", () => {
    const draft = parseWithRules(
      "anota meia hora de code review na segunda",
      context,
    );
    assert.equal(draft.durationMinutes, 30);
    assert.equal(draft.date, "2026-10-05");
    assert.equal(draft.description, "Code review");
  });

  await check("datas nunca no futuro", () => {
    assert.equal(parseDateText("dia 20", context.today), "2026-09-20");
    assert.equal(parseDateText("25/12", context.today), "2025-12-25");
    assert.equal(parseDateText("na terça", context.today), "2026-10-06");
    assert.equal(parseDateText("sábado", context.today), "2026-10-03");
  });

  await check("datas antigas válidas e sem lançamentos futuros", () => {
    assert.equal(validateDraftDate("2026-10-06", context.today), null);
    assert.match(
      validateDraftDate("2026-10-07", context.today) ?? "",
      /futuras/,
    );
    assert.equal(validateDraftDate("2026-04-06", context.today), null);
    assert.equal(
      validateDraftDate("2026-02-30", context.today),
      "Data inválida.",
    );
  });

  console.log("Guarda-corpos do modelo");

  await check("código inventado pelo modelo é ignorado", () => {
    const rules = parseWithRules("registre 1h de reunião", context);
    const draft = mergeWithRules(
      { intent: "log_time", projectCode: "XYZ-999", projectNamedByUser: true },
      rules,
      context,
    );
    assert.equal(draft.projectId, rules.projectId);
    assert.equal(draft.projectGuessed, true);
  });

  await check("projeto citado pelo usuário vence o palpite do modelo", () => {
    const rules = parseWithRules("1h no Portal revisão", context);
    const draft = mergeWithRules(
      { intent: "log_time", projectCode: "OPT-000", projectNamedByUser: false },
      rules,
      context,
    );
    assert.equal(draft.projectId, "p-por");
    assert.equal(draft.projectGuessed, false);
  });

  await check("data futura do modelo cai para a das regras", () => {
    const rules = parseWithRules("1h de reunião ontem", context);
    const draft = mergeWithRules(
      { intent: "log_time", date: "2026-12-01", durationMinutes: 60 },
      rules,
      context,
    );
    assert.equal(draft.date, "2026-10-05");
  });

  console.log("Cards");

  const draft = parseWithRules(
    "registre 1h30 de reunião com meu líder",
    context,
  );
  const ids = { proposalId: "prop-1", requesterOid: "oid-1" };

  await check("card de proposta no chat usa Action.Execute", () => {
    const card = buildProposalCard({
      surface: "message",
      ...ids,
      draft,
      projects: context.projects,
    });
    const actions = card.actions as Array<Record<string, unknown>>;
    assert.equal(card.version, "1.5");
    assert.deepEqual(
      actions.map((a) => [a.type, a.verb]),
      [
        ["Action.Execute", "log.confirm"],
        ["Action.Execute", "log.cancel"],
      ],
    );
    const json = JSON.stringify(card);
    for (const id of [
      "projectId",
      "duration",
      "date",
      "description",
      "billable",
    ]) {
      assert.ok(json.includes(`"id":"${id}"`), `input ${id}`);
    }
    assert.ok(json.includes('"value":"1h30"'));
    assert.ok(
      json.includes("sugerido automaticamente"),
      "aviso de projeto sugerido",
    );
  });

  await check("card no diálogo usa Action.Submit com action no data", () => {
    const card = buildProposalCard({
      surface: "dialog",
      ...ids,
      draft,
      projects: context.projects,
    });
    const actions = card.actions as Array<{
      type: string;
      data: { action: string };
    }>;
    assert.ok(actions.every((a) => a.type === "Action.Submit"));
    assert.equal(actions[0]?.data.action, "log.confirm");
    const request = buildRequestCard(ids);
    assert.ok(JSON.stringify(request).includes('"id":"request"'));
  });

  await check("card de sucesso oferece desfazer", () => {
    const card = buildLoggedCard({
      surface: "message",
      ...ids,
      projectLabel: "CID-001 · Cidade Engenharia",
      date: "2026-10-06",
      durationMinutes: 90,
      description: "Reunião",
      dayTotalLabel: "3h",
    });
    assert.ok(JSON.stringify(card).includes('"verb":"log.undo"'));
  });

  await check("inputs do card voltam ao rascunho", () => {
    const back = readInputs(
      {
        projectId: "p-cid",
        duration: "1h30",
        date: "2026-10-05",
        description: " Daily ",
        workItemId: "12",
      },
      context.today,
    );
    assert.equal(back.durationMinutes, 90);
    assert.equal(back.description, "Daily");
    assert.equal(back.azureWorkItemId, 12);
    assert.equal(minutesToInput(45), "45min");
    assert.equal(minutesToInput(120), "2h");
  });

  console.log("Lembrete pós-reunião");

  const NOW = Date.parse("2026-10-06T15:00:00Z");
  const APP_ID_GRAPH = "22222222-3333-4444-5555-666666666666";
  const minutesAgo = (minutes: number): string =>
    new Date(NOW - minutes * 60_000).toISOString();
  const meeting = (
    id: string,
    endedMinutesAgo: number,
    overrides: Record<string, unknown> = {},
  ) =>
    ({
      id,
      seriesId: null,
      title: `Reunião ${id}`,
      subject: `Reunião ${id}`,
      startIso: minutesAgo(endedMinutesAgo + 30),
      endIso: minutesAgo(endedMinutesAgo),
      minutes: 30,
      scheduledMinutes: 30,
      participants: [],
      participantCount: 2,
      externalCount: 0,
      acceptance: "accepted",
      shape: "small",
      isOnline: true,
      isOrganizer: false,
      isRecurring: false,
      isException: false,
      wasRescheduled: false,
      originalStartIso: null,
      wasClipped: false,
      alreadyLogged: false,
      confidence: "high",
      evidence: "",
      ...overrides,
    }) as unknown as Parameters<typeof selectMeetingsToWatch>[0][number];

  await check(
    "só reuniões que acabaram de terminar e ainda não foram lançadas",
    () => {
      const picked = selectMeetingsToNudge(
        [
          meeting("recente", 5),
          meeting("acabou-agora", 1), // dentro da folga de 2 min
          meeting("em-andamento", -10),
          meeting("de-manha", 180),
          meeting("lancada", 5, { alreadyLogged: true }),
          meeting("duvidosa", 5, { confidence: "low" }),
          meeting("curta", 5, { minutes: 5 }),
          meeting("serie-silenciada", 5, { seriesId: "s-1" }),
        ],
        NOW,
        new Set(["s-1"]),
      );
      assert.deepEqual(
        picked.map((item) => item.id),
        ["recente"],
      );
    },
  );

  await check("duração real da chamada vence a agendada", () => {
    assert.equal(nudgeMinutes(meeting("a", 5, { measuredMinutes: 47 })), 47);
    assert.equal(nudgeMinutes(meeting("b", 5, { measuredMinutes: null })), 30);
  });

  await check("lembrete usa presença e identifica estimativa da agenda", () => {
    const scheduled = meeting("convite", 5);
    assert.match(meetingLabel(scheduled), /duração prevista no convite: 30min/);
    const startIso = minutesAgo(25);
    const endIso = minutesAgo(5);
    const measured = {
      ...scheduled,
      measuredMinutes: 20,
      measuredIntervals: [{ startIso, endIso }],
    };
    assert.equal(
      meetingLabel(measured),
      meetingLabel({
        ...measured,
        startIso,
        endIso,
        measuredIntervals: undefined,
      }),
    );
    const [channelCall] = channelCallsToNudge([
      {
        id: "channel-call",
        startIso,
        endIso,
        minutes: 20,
        isChannelMeeting: true,
        callType: "groupCall",
        otherParticipantName: "",
        callerName: null,
        calleeName: null,
        mediaTypes: [],
      },
    ]);
    assert.equal(channelCall.id, "teams_call:channel-call");
    assert.deepEqual(selectMeetingsToNudge([channelCall], NOW), [channelCall]);
    assert.deepEqual(
      selectMeetingsToNudge(
        [channelCall],
        NOW,
        new Set(),
        new Set([channelCall.id]),
      ),
      [],
    );
  });

  await check("projeto da reunião só com evidência única", () => {
    const projects = [
      {
        id: "vix",
        name: "SHOPPING VIX - Atendimento Lojista",
        code: "SV-1",
        clientName: null,
      },
      {
        id: "arc1",
        name: "ARCELOR MITTAL - Antônio",
        code: "AM-1",
        clientName: null,
      },
      {
        id: "arc2",
        name: "ARCELOR MITTAL - Estivagem",
        code: "AM-2",
        clientName: null,
      },
    ];
    assert.equal(
      matchProjectBySubject("Shopping Vix - Daily", projects)?.id,
      "vix",
    );
    assert.equal(
      matchProjectBySubject("Arcelor Mittal - alinhamento", projects),
      null,
      "cliente com dois projetos fica sem projeto",
    );
    assert.equal(matchProjectBySubject("1:1 com o líder", projects), null);
  });

  await check("card de reunião: Registrar, Ignorar e mais opções", () => {
    const card = buildProposalCard({
      surface: "message",
      proposalId: "prop-m",
      requesterOid: "oid-1",
      draft: {
        durationMinutes: 30,
        date: "2026-10-06",
        description: "Daily Shopping Vix",
        projectId: null,
        projectGuessed: false,
        azureWorkItemId: null,
        source: "rules",
      },
      projects: context.projects,
      meeting: { label: "Daily Shopping Vix · 09:00–09:30", seriesId: "s-9" },
    });
    const json = JSON.stringify(card);
    assert.ok(json.includes("Sua reunião terminou"));
    assert.ok(json.includes('"verb":"meeting.dismiss"'));
    assert.ok(json.includes('"verb":"meeting.mute_series"'));
    assert.ok(json.includes('"verb":"meeting.mute_all"'));
    assert.ok(json.includes('"seriesId":"s-9"'), "série viaja no card");
    assert.ok(json.includes("Não achei o projeto pela agenda"));
    assert.ok(!json.includes("sugerido automaticamente"));
  });

  console.log("Aviso instantâneo (Graph meetingCallEvents)");

  const { privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const certificateDer = createSelfSignedCertificate({
    privateKey,
    commonName: "OptSolv Time - teste",
    notBefore: new Date("2026-10-01T00:00:00Z"),
    notAfter: new Date("2028-10-01T00:00:00Z"),
  });
  const privateKeyPem = privateKey
    .export({ type: "pkcs8", format: "pem" })
    .toString();

  await check("certificado autoassinado é X.509 válido e verificável", () => {
    const certificate = new crypto.X509Certificate(certificateDer);
    assert.equal(certificate.subject, "CN=OptSolv Time - teste");
    assert.ok(certificate.verify(certificate.publicKey), "assinatura própria");
    assert.equal(
      certificate.publicKey
        .export({ type: "spki", format: "der" })
        .toString("hex"),
      crypto
        .createPublicKey(privateKey)
        .export({ type: "spki", format: "der" })
        .toString("hex"),
    );
  });

  /** Encrypts exactly like Microsoft Graph does for rich notifications. */
  const encryptLikeGraph = (payload: unknown) => {
    const symmetricKey = crypto.randomBytes(32);
    const cipher = crypto.createCipheriv(
      "aes-256-cbc",
      symmetricKey,
      symmetricKey.subarray(0, 16),
    );
    const data = Buffer.concat([
      cipher.update(JSON.stringify(payload), "utf8"),
      cipher.final(),
    ]);
    const publicKey = new crypto.X509Certificate(certificateDer).publicKey;
    return {
      data: data.toString("base64"),
      dataSignature: crypto
        .createHmac("sha256", symmetricKey)
        .update(data)
        .digest("base64"),
      dataKey: crypto
        .publicEncrypt(
          {
            key: publicKey,
            padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
            oaepHash: "sha1",
          },
          symmetricKey,
        )
        .toString("base64"),
      encryptionCertificateId: "test-key",
    };
  };

  await check("decifra notificação cifrada como o Graph cifra", () => {
    const event = {
      eventType: "rosterUpdated",
      eventDateTime: "2026-10-07T13:30:00Z",
      "participants@delta": [
        {
          info: { identity: { user: { id: "oid-1" } } },
          removedState: { reason: "Participant has left the meeting call." },
        },
      ],
    };
    assert.deepEqual(
      decryptNotificationContent(encryptLikeGraph(event), privateKeyPem),
      event,
    );
  });

  await check("conteúdo adulterado é rejeitado antes de decifrar", () => {
    const content = encryptLikeGraph({ eventType: "callEnded" });
    const tampered = Buffer.from(content.data, "base64");
    tampered[0] = (tampered[0] ?? 0) ^ 0xff;
    assert.throws(
      () =>
        decryptNotificationContent(
          { ...content, data: tampered.toString("base64") },
          privateKeyPem,
        ),
      NotificationDecryptionError,
    );
  });

  await check(
    "lote sem tokens de validação da Microsoft é recusado",
    async () => {
      const ids = { appId: APP_ID_GRAPH, tenantId: APP_ID_GRAPH };
      assert.equal(await verifyValidationTokens(null, ids), false);
      assert.equal(await verifyValidationTokens([], ids), false);
      assert.equal(await verifyValidationTokens(["nao.e.jwt"], ids), false);
    },
  );

  await check("monitora só reuniões do Teams próximas ou em andamento", () => {
    const at = (minutesFromNow: number) =>
      new Date(NOW + minutesFromNow * 60_000).toISOString();
    const online = (id: string, start: number, end: number, extra = {}) =>
      meeting(id, 0, {
        isOnline: true,
        joinWebUrl: `https://teams.microsoft.com/l/meetup-join/${id}`,
        startIso: at(start),
        endIso: at(end),
        ...extra,
      });
    const watched = selectMeetingsToWatch(
      [
        online("em-andamento", -20, 10),
        online("comeca-em-30", 30, 60),
        online("amanha-cedo", 300, 330),
        online("terminou-ha-2h", -180, -120),
        online("terminou-ha-5min", -45, -5),
        online("presencial", -20, 10, { isOnline: false, joinWebUrl: null }),
      ],
      NOW,
    );
    assert.deepEqual(
      watched.map((item) => item.id),
      ["em-andamento", "comeca-em-30"],
    );
    assert.equal(hashJoinUrl(" x "), hashJoinUrl("x"));
  });

  await check("cron não atropela reunião ainda monitorada ao vivo", () => {
    const picked = selectMeetingsToNudge(
      [meeting("ao-vivo", 5), meeting("sem-teams", 5)],
      NOW,
      new Set(),
      new Set(["ao-vivo"]),
    );
    assert.deepEqual(
      picked.map((item) => item.id),
      ["sem-teams"],
    );
  });

  console.log("Pacote do app");

  const APP_ID = "11111111-2222-3333-4444-555555555555";

  await check("manifest declara bot e extensão em qualquer conversa", () => {
    const manifest = buildTeamsManifest(APP_ID) as {
      id: string;
      bots: Array<{ botId: string; scopes: string[] }>;
      composeExtensions: Array<{
        commands: Array<{
          type: string;
          context: string[];
          fetchTask: boolean;
        }>;
      }>;
    };
    assert.equal(manifest.id, APP_ID);
    assert.deepEqual(manifest.bots[0]?.scopes, [
      "personal",
      "groupChat",
      "team",
    ]);
    const command = manifest.composeExtensions[0]?.commands[0];
    assert.equal(command?.type, "action");
    assert.equal(command?.fetchTask, true);
    assert.deepEqual(command?.context, ["compose", "commandBox", "message"]);
  });

  interface ZipFile {
    name: string;
    data: Buffer;
  }

  function readZip(zip: Buffer): ZipFile[] {
    const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    assert.ok(end > 0, "EOCD presente");
    const count = zip.readUInt16LE(end + 10);
    let cursor = zip.readUInt32LE(end + 16);
    const files: ZipFile[] = [];

    for (let i = 0; i < count; i++) {
      assert.equal(zip.readUInt32LE(cursor), 0x02014b50, "central header");
      const crc = zip.readUInt32LE(cursor + 16);
      const size = zip.readUInt32LE(cursor + 20);
      const nameLength = zip.readUInt16LE(cursor + 28);
      const localOffset = zip.readUInt32LE(cursor + 42);
      const name = zip
        .subarray(cursor + 46, cursor + 46 + nameLength)
        .toString("utf8");

      const localNameLength = zip.readUInt16LE(localOffset + 26);
      const dataStart = localOffset + 30 + localNameLength;
      const data = zip.subarray(dataStart, dataStart + size);
      assert.equal(crc32(data), crc, `CRC de ${name}`);

      files.push({ name, data });
      cursor += 46 + nameLength;
    }
    return files;
  }

  function readPngSize(png: Buffer): { width: number; height: number } {
    assert.deepEqual(
      [...png.subarray(0, 8)],
      [137, 80, 78, 71, 13, 10, 26, 10],
    );
    return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
  }

  await check("zip válido com manifest e ícones nos tamanhos do Teams", () => {
    const files = readZip(buildTeamsAppPackage(APP_ID));
    assert.deepEqual(
      files.map((f) => f.name),
      ["manifest.json", "color.png", "outline.png"],
    );
    const manifest = JSON.parse(files[0]?.data.toString("utf8") ?? "{}") as {
      id: string;
    };
    assert.equal(manifest.id, APP_ID);
    assert.deepEqual(readPngSize(files[1]?.data ?? Buffer.alloc(0)), {
      width: 192,
      height: 192,
    });
    assert.deepEqual(readPngSize(files[2]?.data ?? Buffer.alloc(0)), {
      width: 32,
      height: 32,
    });
  });

  await check("ícone outline é branco sobre transparente", () => {
    const files = readZip(buildTeamsAppPackage(APP_ID));
    const png = files[2]?.data ?? Buffer.alloc(0);
    const idat = png.indexOf(Buffer.from("IDAT"));
    const length = png.readUInt32BE(idat - 4);
    const raw = inflateSync(png.subarray(idat + 4, idat + 4 + length));
    let transparent = 0;
    let opaqueWhite = 0;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const at = y * (32 * 4 + 1) + 1 + x * 4;
        if (raw[at + 3] === 0) transparent++;
        if (raw[at + 3] === 255 && raw[at] === 255) opaqueWhite++;
      }
    }
    assert.ok(transparent > 400, "fundo transparente");
    assert.ok(opaqueWhite > 50, "glifo branco");
  });

  console.log("Segurança");

  await check(
    "requisição sem token ou com token malformado é recusada",
    async () => {
      const activity = { serviceUrl: "https://smba.trafficmanager.net/br/" };
      assert.deepEqual(await verifyInboundRequest(null, activity, APP_ID), {
        ok: false,
        reason: "missing_token",
      });
      assert.deepEqual(
        await verifyInboundRequest("Bearer not.a.jwt", activity, APP_ID),
        {
          ok: false,
          reason: "invalid_token",
        },
      );
    },
  );

  await check("serviceUrl fora da Microsoft é recusado (SSRF)", () => {
    assert.ok(isTrustedServiceUrl("https://smba.trafficmanager.net/br/"));
    assert.ok(
      isTrustedServiceUrl("https://smba.infra.gcc.teams.microsoft.com/"),
    );
    assert.ok(!isTrustedServiceUrl("https://evil.example.com/"));
    assert.ok(!isTrustedServiceUrl("https://trafficmanager.net.evil.com/"));
    assert.ok(!isTrustedServiceUrl("http://smba.trafficmanager.net/br/"));
    assert.ok(!isTrustedServiceUrl("http://localhost:3978/"));
  });

  console.log(`\n${passed} verificações do app do Teams passaram.`);
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
