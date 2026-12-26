import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ChallengePayload } from "@/features/duels/server/service";
import type { ProfilePayload } from "@/features/profile/server/service";
import {
  buildChallengeCardModel,
  buildProfileCardModel,
  type ChallengeCardModel,
  type ProfileCardModel,
} from "./model";

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
export const OG_IMAGE_SIZE = { width: OG_WIDTH, height: OG_HEIGHT } as const;
export const OG_IMAGE_HEADERS = {
  "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
};

const FONT_FAMILY = '"Noto Sans Devanagari", "Noto Sans Latin"';

interface OgFont {
  name: string;
  data: Buffer;
  weight: 400 | 700;
  style: "normal";
}

let fontCache: Promise<OgFont[]> | null = null;

function loadFonts(): Promise<OgFont[]> {
  if (!fontCache) {
    const fontDir = join(process.cwd(), "src/assets/fonts");
    fontCache = Promise.all([
      readFile(join(fontDir, "NotoSansDevanagari-Regular.woff")),
      readFile(join(fontDir, "NotoSansDevanagari-Latin-Regular.woff")),
      readFile(join(fontDir, "NotoSansDevanagari-Bold.woff")),
      readFile(join(fontDir, "NotoSansDevanagari-Latin-Bold.woff")),
    ]).then(([hindiRegular, latinRegular, hindiBold, latinBold]) => [
      { name: "Noto Sans Devanagari", data: hindiRegular, weight: 400, style: "normal" },
      { name: "Noto Sans Latin", data: latinRegular, weight: 400, style: "normal" },
      { name: "Noto Sans Devanagari", data: hindiBold, weight: 700, style: "normal" },
      { name: "Noto Sans Latin", data: latinBold, weight: 700, style: "normal" },
    ]);
  }
  return fontCache;
}

function BrandMark() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <div
        style={{
          width: 46,
          height: 46,
          borderRadius: 14,
          backgroundColor: "#E96C2F",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#FFFFFF",
          fontSize: 28,
          fontWeight: 700,
        }}
      >
        P
      </div>
      <div style={{ display: "flex", fontSize: 23, fontWeight: 700, letterSpacing: 2 }}>
        PageQuest
      </div>
    </div>
  );
}

function DuelPerson({
  person,
  accent,
}: {
  person: ChallengeCardModel["left"];
  accent?: boolean;
}) {
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        padding: "22px 26px",
        borderRadius: 22,
        backgroundColor: accent ? "#1F2937" : "#FFFFFF",
        color: accent ? "#FFF8EF" : "#1F2937",
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: 19,
          letterSpacing: 1,
          color: accent ? "#FDBA74" : "#9A6B4A",
        }}
      >
        {person.label}
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", fontSize: 31, fontWeight: 700, lineHeight: 1.2 }}>
          {person.name}
        </div>
        <div style={{ display: "flex", fontSize: 40, fontWeight: 700, color: accent ? "#FDBA74" : "#E96C2F" }}>
          {person.score}
        </div>
      </div>
    </div>
  );
}

function ChallengeCard({ model }: { model: ChallengeCardModel }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "52px 64px",
        fontFamily: FONT_FAMILY,
        color: "#1F2937",
        backgroundColor: "#FFF8EF",
        backgroundImage: "linear-gradient(135deg, #FFF8EF 0%, #FFE3C7 100%)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <BrandMark />
          <div style={{ display: "flex", fontSize: 19, letterSpacing: 2, color: "#9A6B4A" }}>
            · {model.eyebrow}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            padding: "12px 22px",
            borderRadius: 999,
            backgroundColor: "#1F2937",
            color: "#FFF8EF",
            fontSize: 23,
            fontWeight: 700,
          }}
        >
          {model.badge}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div
          style={{
            display: "flex",
            fontSize: 52,
            fontWeight: 700,
            lineHeight: 1.15,
            maxHeight: 122,
            overflow: "hidden",
          }}
        >
          {model.title}
        </div>
        <div style={{ display: "flex", fontSize: 25, color: "#6B7280" }}>{model.subtitle}</div>
      </div>

      <div style={{ display: "flex", gap: 22 }}>
        <DuelPerson person={model.left} accent />
        <DuelPerson person={model.right} />
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 20,
          color: "#9A6B4A",
        }}
      >
        <div style={{ display: "flex", fontWeight: 700, letterSpacing: 1 }}>{model.footer}</div>
        <div style={{ display: "flex" }}>Read. Listen. Battle. Climb.</div>
      </div>
    </div>
  );
}

function ProfileCard({ model }: { model: ProfileCardModel }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "52px 64px",
        fontFamily: FONT_FAMILY,
        color: "#F8FAFC",
        backgroundColor: "#0F172A",
        backgroundImage: "linear-gradient(135deg, #0F172A 0%, #1E293B 100%)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <BrandMark />
          <div style={{ display: "flex", fontSize: 19, letterSpacing: 2, color: "#94A3B8" }}>
            · {model.eyebrow}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            padding: "10px 20px",
            borderRadius: 999,
            backgroundColor: "#FDBA74",
            color: "#1F2937",
            fontSize: 22,
            fontWeight: 700,
          }}
        >
          {model.levelLabel}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 34 }}>
        <div
          style={{
            width: 148,
            height: 148,
            borderRadius: 999,
            backgroundColor: "#E96C2F",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 76,
            fontWeight: 700,
            color: "#FFFFFF",
          }}
        >
          {model.avatarInitial}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 800 }}>
          <div
            style={{
              display: "flex",
              fontSize: 56,
              fontWeight: 700,
              lineHeight: 1.1,
              overflow: "hidden",
              maxHeight: 128,
            }}
          >
            {model.displayName}
          </div>
          <div style={{ display: "flex", fontSize: 30, color: "#FDBA74" }}>{model.levelTitle}</div>
        </div>
      </div>

      <div style={{ display: "flex", gap: 20 }}>
        {model.stats.map((stat) => (
          <div
            key={stat.label}
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              gap: 6,
              padding: "20px 24px",
              borderRadius: 20,
              backgroundColor: "rgba(255,255,255,0.08)",
            }}
          >
            <div style={{ display: "flex", fontSize: 19, letterSpacing: 1, color: "#94A3B8" }}>
              {stat.label}
            </div>
            <div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>{stat.value}</div>
          </div>
        ))}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          fontSize: 20,
          color: "#94A3B8",
        }}
      >
        <div style={{ display: "flex" }}>{model.footer}</div>
        <div style={{ display: "flex", letterSpacing: 1 }}>pagequest</div>
      </div>
    </div>
  );
}

export async function renderChallengeCard(challenge: ChallengePayload): Promise<ImageResponse> {
  const fonts = await loadFonts();
  return new ImageResponse(<ChallengeCard model={buildChallengeCardModel(challenge)} />, {
    ...OG_IMAGE_SIZE,
    fonts,
    headers: OG_IMAGE_HEADERS,
  });
}

export async function renderProfileCard(profile: ProfilePayload): Promise<ImageResponse> {
  const fonts = await loadFonts();
  return new ImageResponse(<ProfileCard model={buildProfileCardModel(profile)} />, {
    ...OG_IMAGE_SIZE,
    fonts,
    headers: OG_IMAGE_HEADERS,
  });
}
