import { QUIZ_QUESTION_COUNT } from "@/lib/game";
import type { ChallengePayload } from "@/features/duels/server/service";
import type { ProfilePayload } from "@/features/profile/server/service";

export interface DuelPersonCard {
  label: string;
  name: string;
  score: string;
}

export interface ChallengeCardModel {
  eyebrow: string;
  title: string;
  subtitle: string;
  badge: string;
  left: DuelPersonCard;
  right: DuelPersonCard;
  footer: string;
}

export interface ProfileStat {
  label: string;
  value: string;
}

export interface ProfileCardModel {
  eyebrow: string;
  displayName: string;
  avatarInitial: string;
  levelLabel: string;
  levelTitle: string;
  stats: ProfileStat[];
  footer: string;
}

function scoreLabel(score: number): string {
  return `${score}/${QUIZ_QUESTION_COUNT}`;
}

export function buildChallengeCardModel(challenge: ChallengePayload): ChallengeCardModel {
  const creator = challenge.creator;
  const invitee = challenge.invitee;
  const left: DuelPersonCard = {
    label: "Challenge bheja",
    name: creator.displayName,
    score: scoreLabel(creator.score),
  };

  let right: DuelPersonCard;
  let badge: string;
  let subtitle: string;

  if (challenge.status === "completed" && invitee) {
    right = {
      label: "Challenge liya",
      name: invitee.displayName,
      score: scoreLabel(invitee.score),
    };
    if (invitee.score === creator.score) {
      badge = "Barabar!";
      subtitle = "Dono ne quiz poora kiya — koi haar-jeet nahi";
    } else {
      const winner = invitee.score > creator.score ? invitee : creator;
      badge = `${winner.displayName} jeeta!`;
      subtitle = "Dono ne quiz poora kiya — yeh raha final score";
    }
  } else if (challenge.status === "expired") {
    right = { label: "Challenge liya", name: "Koi nahi", score: "—" };
    badge = "Expire ho gaya";
    subtitle = "Yeh challenge 7 din me poori nahi ho payi";
  } else {
    right = { label: "Tumhari baari", name: "Abhi khelo", score: "?" };
    badge = "Challenge open hai";
    subtitle = "Dost ka challenge — wahi quiz khelo, apna score banao";
  }

  return {
    eyebrow: "PAGEQUEST · ASYNC DUEL",
    title: challenge.passage.title,
    subtitle,
    badge,
    left,
    right,
    footer: `Challenge code ${challenge.code}`,
  };
}

export function buildProfileCardModel(profile: ProfilePayload): ProfileCardModel {
  const trimmedName = profile.displayName.trim();
  const avatarInitial = Array.from(trimmedName)[0]?.toUpperCase() ?? "P";
  const streakDays = `${profile.streak} din`;
  return {
    eyebrow: "PAGEQUEST · READER PROFILE",
    displayName: profile.displayName,
    avatarInitial,
    levelLabel: `Level ${profile.level.level}`,
    levelTitle: profile.level.title,
    stats: [
      { label: "Total XP", value: String(profile.totalXp) },
      { label: "Weekly XP", value: String(profile.weeklyXp) },
      { label: "Streak", value: streakDays },
    ],
    footer: "Read. Listen. Battle. Climb.",
  };
}
