import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { authTables } from "@convex-dev/auth/server";

const applicationTables = {
  accounts: defineTable({
    accountNumber: v.string(),
    accountHolder: v.string(),
    accountType: v.union(v.literal("checking"), v.literal("savings"), v.literal("business")),
    balance: v.number(),
    riskScore: v.number(), // 0-100, higher = more risky
    isActive: v.boolean(),
    createdAt: v.number(),
  }).index("by_account_number", ["accountNumber"]),

  transactions: defineTable({
    fromAccountId: v.id("accounts"),
    toAccountId: v.id("accounts"),
    amount: v.number(),
    transactionType: v.union(
      v.literal("transfer"),
      v.literal("deposit"),
      v.literal("withdrawal"),
      v.literal("payment")
    ),
    timestamp: v.number(),
    description: v.string(),
    isFlagged: v.boolean(),
    riskLevel: v.union(v.literal("low"), v.literal("medium"), v.literal("high")),
  })
    .index("by_from_account", ["fromAccountId"])
    .index("by_to_account", ["toAccountId"])
    .index("by_timestamp", ["timestamp"]),

  fraudAlerts: defineTable({
    transactionId: v.id("transactions"),
    alertType: v.union(
      v.literal("unusual_amount"),
      v.literal("rapid_succession"),
      v.literal("suspicious_network"),
      v.literal("circular_transfer"),
      v.literal("velocity_anomaly")
    ),
    severity: v.union(v.literal("low"), v.literal("medium"), v.literal("high"), v.literal("critical")),
    description: v.string(),
    isResolved: v.boolean(),
    createdAt: v.number(),
  }).index("by_transaction", ["transactionId"]),

  networkAnalysis: defineTable({
    analysisId: v.string(),
    accountIds: v.array(v.id("accounts")),
    transactionIds: v.array(v.id("transactions")),
    networkType: v.union(v.literal("cluster"), v.literal("chain"), v.literal("star"), v.literal("circular")),
    riskScore: v.number(),
    description: v.string(),
    createdAt: v.number(),
  }).index("by_analysis_id", ["analysisId"]),
};

export default defineSchema({
  ...authTables,
  ...applicationTables,
});
