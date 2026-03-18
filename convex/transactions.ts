import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

export const createTransaction = mutation({
  args: {
    fromAccountId: v.id("accounts"),
    toAccountId: v.id("accounts"),
    amount: v.number(),
    transactionType: v.union(
      v.literal("transfer"),
      v.literal("deposit"),
      v.literal("withdrawal"),
      v.literal("payment")
    ),
    description: v.string(),
  },
  handler: async (ctx, args) => {
    // Basic fraud detection logic
    let riskLevel: "low" | "medium" | "high" = "low";
    let isFlagged = false;

    // Check for unusual amounts (over $10,000)
    if (args.amount > 10000) {
      riskLevel = "high";
      isFlagged = true;
    } else if (args.amount > 5000) {
      riskLevel = "medium";
    }

    // Check for rapid succession (more than 3 transactions in last hour from same account)
    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    const recentTransactions = await ctx.db
      .query("transactions")
      .withIndex("by_from_account", (q) => q.eq("fromAccountId", args.fromAccountId))
      .filter((q) => q.gt(q.field("timestamp"), oneHourAgo))
      .collect();

    if (recentTransactions.length >= 3) {
      riskLevel = "high";
      isFlagged = true;
    }

    const transactionId = await ctx.db.insert("transactions", {
      fromAccountId: args.fromAccountId,
      toAccountId: args.toAccountId,
      amount: args.amount,
      transactionType: args.transactionType,
      timestamp: Date.now(),
      description: args.description,
      isFlagged,
      riskLevel,
    });

    // Update account balances
    const fromAccount = await ctx.db.get(args.fromAccountId);
    const toAccount = await ctx.db.get(args.toAccountId);

    if (fromAccount && toAccount) {
      await ctx.db.patch(args.fromAccountId, {
        balance: fromAccount.balance - args.amount,
      });
      await ctx.db.patch(args.toAccountId, {
        balance: toAccount.balance + args.amount,
      });
    }

    // Create fraud alert if flagged
    if (isFlagged) {
      await ctx.db.insert("fraudAlerts", {
        transactionId,
        alertType: args.amount > 10000 ? "unusual_amount" : "rapid_succession",
        severity: riskLevel === "high" ? "high" : "medium",
        description: args.amount > 10000 
          ? `Large transaction of $${args.amount.toLocaleString()}` 
          : `Rapid succession of transactions detected`,
        isResolved: false,
        createdAt: Date.now(),
      });
    }

    return transactionId;
  },
});

export const getAllTransactions = query({
  args: {},
  handler: async (ctx) => {
    const transactions = await ctx.db.query("transactions").order("desc").collect();
    
    // Enrich with account information
    const enrichedTransactions = await Promise.all(
      transactions.map(async (transaction) => {
        const fromAccount = await ctx.db.get(transaction.fromAccountId);
        const toAccount = await ctx.db.get(transaction.toAccountId);
        
        return {
          ...transaction,
          fromAccount: fromAccount ? {
            accountNumber: fromAccount.accountNumber,
            accountHolder: fromAccount.accountHolder,
          } : null,
          toAccount: toAccount ? {
            accountNumber: toAccount.accountNumber,
            accountHolder: toAccount.accountHolder,
          } : null,
        };
      })
    );

    return enrichedTransactions;
  },
});

export const getTransactionsByAccount = query({
  args: { accountId: v.id("accounts") },
  handler: async (ctx, args) => {
    const outgoing = await ctx.db
      .query("transactions")
      .withIndex("by_from_account", (q) => q.eq("fromAccountId", args.accountId))
      .collect();
    
    const incoming = await ctx.db
      .query("transactions")
      .withIndex("by_to_account", (q) => q.eq("toAccountId", args.accountId))
      .collect();

    return [...outgoing, ...incoming].sort((a, b) => b.timestamp - a.timestamp);
  },
});

export const initializeSampleTransactions = mutation({
  args: {},
  handler: async (ctx) => {
    const accounts = await ctx.db.query("accounts").collect();
    if (accounts.length < 4) {
      throw new Error("Need at least 4 accounts to create sample transactions");
    }

    const existingTransactions = await ctx.db.query("transactions").collect();
    if (existingTransactions.length > 0) {
      return "Sample transactions already exist";
    }

    // Create various transaction patterns including suspicious ones
    const sampleTransactions = [
      // Normal transactions
      { from: 0, to: 1, amount: 500, type: "transfer" as const, desc: "Rent payment" },
      { from: 1, to: 2, amount: 1200, type: "payment" as const, desc: "Invoice payment" },
      { from: 2, to: 3, amount: 800, type: "transfer" as const, desc: "Service fee" },
      
      // Suspicious pattern: Circular transfers
      { from: 3, to: 4, amount: 5000, type: "transfer" as const, desc: "Business transfer" },
      { from: 4, to: 5, amount: 4900, type: "transfer" as const, desc: "Investment" },
      { from: 5, to: 3, amount: 4800, type: "transfer" as const, desc: "Return payment" },
      
      // Large suspicious transaction
      { from: 6, to: 7, amount: 15000, type: "transfer" as const, desc: "Large transfer" },
      
      // Rapid succession pattern (will be created with small time gaps)
      { from: 0, to: 2, amount: 1000, type: "transfer" as const, desc: "Quick transfer 1" },
      { from: 0, to: 3, amount: 1100, type: "transfer" as const, desc: "Quick transfer 2" },
      { from: 0, to: 4, amount: 1200, type: "transfer" as const, desc: "Quick transfer 3" },
      { from: 0, to: 5, amount: 1300, type: "transfer" as const, desc: "Quick transfer 4" },
    ];

    const baseTime = Date.now() - 24 * 60 * 60 * 1000; // 24 hours ago
    
    for (let i = 0; i < sampleTransactions.length; i++) {
      const tx = sampleTransactions[i];
      const fromAccount = accounts[tx.from];
      const toAccount = accounts[tx.to];
      
      if (fromAccount && toAccount) {
        // Create timestamp - rapid succession transactions get small gaps
        let timestamp = baseTime + (i * 60 * 60 * 1000); // 1 hour apart normally
        if (i >= 7 && i <= 10) { // Rapid succession transactions
          timestamp = baseTime + 20 * 60 * 60 * 1000 + (i - 7) * 5 * 60 * 1000; // 5 minutes apart
        }

        await ctx.db.insert("transactions", {
          fromAccountId: fromAccount._id,
          toAccountId: toAccount._id,
          amount: tx.amount,
          transactionType: tx.type,
          timestamp,
          description: tx.desc,
          isFlagged: tx.amount > 10000,
          riskLevel: tx.amount > 10000 ? "high" : tx.amount > 5000 ? "medium" : "low",
        });

        // Update balances
        await ctx.db.patch(fromAccount._id, {
          balance: fromAccount.balance - tx.amount,
        });
        await ctx.db.patch(toAccount._id, {
          balance: toAccount.balance + tx.amount,
        });
      }
    }

    return "Sample transactions created successfully";
  },
});
