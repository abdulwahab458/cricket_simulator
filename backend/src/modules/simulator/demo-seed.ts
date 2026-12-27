import { prisma } from "../../config/database.js";
import type { PlayerRole } from "../../generated/prisma/client.js";

type SeedPlayer = {
  name: string;
  role: PlayerRole;
};

const teams = [
  {
    id: "team-india",
    name: "India",
    shortName: "IND",
    players: [
      { name: "Rohit Sharma", role: "BATTER" },
      { name: "Yashasvi Jaiswal", role: "BATTER" },
      { name: "Virat Kohli", role: "BATTER" },
      { name: "Suryakumar Yadav", role: "BATTER" },
      { name: "Rishabh Pant", role: "WICKET_KEEPER" },
      { name: "Hardik Pandya", role: "ALL_ROUNDER" },
      { name: "Ravindra Jadeja", role: "ALL_ROUNDER" },
      { name: "Axar Patel", role: "ALL_ROUNDER" },
      { name: "Jasprit Bumrah", role: "BOWLER" },
      { name: "Arshdeep Singh", role: "BOWLER" },
      { name: "Kuldeep Yadav", role: "BOWLER" },
    ],
  },
  {
    id: "team-australia",
    name: "Australia",
    shortName: "AUS",
    players: [
      { name: "Travis Head", role: "BATTER" },
      { name: "David Warner", role: "BATTER" },
      { name: "Steve Smith", role: "BATTER" },
      { name: "Mitchell Marsh", role: "ALL_ROUNDER" },
      { name: "Josh Inglis", role: "WICKET_KEEPER" },
      { name: "Glenn Maxwell", role: "ALL_ROUNDER" },
      { name: "Marcus Stoinis", role: "ALL_ROUNDER" },
      { name: "Pat Cummins", role: "BOWLER" },
      { name: "Mitchell Starc", role: "BOWLER" },
      { name: "Josh Hazlewood", role: "BOWLER" },
      { name: "Adam Zampa", role: "BOWLER" },
    ],
  },
] satisfies Array<{
  id: string;
  name: string;
  shortName: string;
  players: SeedPlayer[];
}>;

export async function seedDemoMatch(): Promise<void> {
  const seededTeams = [];
  for (const teamData of teams) {
    seededTeams.push(
      await prisma.team.upsert({
        where: { id: teamData.id },
        update: {},
        create: {
          id: teamData.id,
          name: teamData.name,
          shortName: teamData.shortName,
        },
      }),
    );
  }

  for (const [teamIndex, teamData] of teams.entries()) {
    const team = seededTeams[teamIndex];
    if (!team) {
      throw new Error(`Failed to seed team ${teamData.name}.`);
    }

    await prisma.player.createMany({
      data: teamData.players.map((player, playerIndex) => ({
        name: player.name,
        role: player.role,
        teamId: team.id,
        jerseyNumber: playerIndex + 1,
      })),
      skipDuplicates: true,
    });
  }

  const homeTeam = seededTeams[0];
  const awayTeam = seededTeams[1];
  if (!homeTeam || !awayTeam) {
    throw new Error("The demo match requires two seeded teams.");
  }

  await prisma.match.upsert({
    where: { id: "demo" },
    update: {},
    create: {
      id: "demo",
      name: "India vs Australia",
      format: "T20",
      status: "ACTIVE",
      simulationStatus: "RUNNING",
      nextSeq: 1,
      homeTeamId: homeTeam.id,
      awayTeamId: awayTeam.id,
    },
  });

  await prisma.innings.upsert({
    where: {
      matchId_cycleNumber_inningsNumber: {
        matchId: "demo",
        cycleNumber: 1,
        inningsNumber: 1,
      },
    },
    update: {},
    create: {
      matchId: "demo",
      cycleNumber: 1,
      inningsNumber: 1,
      battingTeamId: homeTeam.id,
      bowlingTeamId: awayTeam.id,
      status: "IN_PROGRESS",
      totalRuns: 0,
      wickets: 0,
      legalBalls: 0,
      startedAt: new Date(),
    },
  });
}
