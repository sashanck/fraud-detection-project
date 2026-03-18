import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

export const createAccount = mutation({
  args: {
    accountNumber: v.string(),
    accountHolder: v.string(),
    accountType: v.union(v.literal("checking"), v.literal("savings"), v.literal("business")),
    initialBalance: v.number(),
  },
  handler: async (ctx, args) => {
    const accountId = await ctx.db.insert("accounts", {
      accountNumber: args.accountNumber,
      accountHolder: args.accountHolder,
      accountType: args.accountType,
      balance: args.initialBalance,
      riskScore: 0,
      isActive: true,
      createdAt: Date.now(),
    });
    return accountId;
  },
});

export const getAllAccounts = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("accounts").collect();
  },
});

export const getAccountById = query({
  args: { accountId: v.id("accounts") },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.accountId);
  },
});

export const updateAccountBalance = mutation({
  args: {
    accountId: v.id("accounts"),
    newBalance: v.number(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.accountId, {
      balance: args.newBalance,
    });
  },
});

export const updateRiskScore = mutation({
  args: {
    accountId: v.id("accounts"),
    riskScore: v.number(),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.accountId, {
      riskScore: Math.max(0, Math.min(100, args.riskScore)),
    });
  },
});

export const initializeSampleAccounts = mutation({
  args: {},
  handler: async (ctx) => {
    const existingAccounts = await ctx.db.query("accounts").collect();
    if (existingAccounts.length > 0) {
      return "Sample accounts already exist";
    }

    const sampleAccounts = [
      { accountNumber: "ACC001", accountHolder: "Alice Johnson", accountType: "checking" as const, balance: 15000 },
      { accountNumber: "ACC002", accountHolder: "Bob Smith", accountType: "savings" as const, balance: 25000 },
      { accountNumber: "ACC003", accountHolder: "Charlie Brown", accountType: "business" as const, balance: 50000 },
      { accountNumber: "ACC004", accountHolder: "Diana Prince", accountType: "checking" as const, balance: 8000 },
      { accountNumber: "ACC005", accountHolder: "Eve Wilson", accountType: "savings" as const, balance: 12000 },
      { accountNumber: "ACC006", accountHolder: "Frank Miller", accountType: "business" as const, balance: 75000 },
      { accountNumber: "ACC007", accountHolder: "Grace Lee", accountType: "checking" as const, balance: 3000 },
      { accountNumber: "ACC008", accountHolder: "Henry Davis", accountType: "savings" as const, balance: 18000 },
    ];

    for (const account of sampleAccounts) {
      await ctx.db.insert("accounts", {
        ...account,
        riskScore: Math.floor(Math.random() * 30), // Random initial risk score 0-30
        isActive: true,
        createdAt: Date.now() - Math.random() * 30 * 24 * 60 * 60 * 1000, // Random creation time in last 30 days
      });
    }

    return "Sample accounts created successfully";
  },
});
