import { query, mutation } from "./_generated/server";
import { v } from "convex/values";

export const getAllFraudAlerts = query({
  args: {},
  handler: async (ctx) => {
    const alerts = await ctx.db.query("fraudAlerts").order("desc").collect();
    
    // Enrich with transaction and account information
    const enrichedAlerts = await Promise.all(
      alerts.map(async (alert) => {
        const transaction = await ctx.db.get(alert.transactionId);
        if (!transaction) return { ...alert, transaction: null };

        const fromAccount = await ctx.db.get(transaction.fromAccountId);
        const toAccount = await ctx.db.get(transaction.toAccountId);

        return {
          ...alert,
          transaction: {
            ...transaction,
            fromAccount: fromAccount ? {
              accountNumber: fromAccount.accountNumber,
              accountHolder: fromAccount.accountHolder,
            } : null,
            toAccount: toAccount ? {
              accountNumber: toAccount.accountNumber,
              accountHolder: toAccount.accountHolder,
            } : null,
          },
        };
      })
    );

    return enrichedAlerts;
  },
});

export const analyzeCircularTransfers = query({
  args: {},
  handler: async (ctx) => {
    const transactions = await ctx.db.query("transactions").collect();
    const accounts = await ctx.db.query("accounts").collect();
    
    // Build adjacency list for transaction graph
    const graph: Record<string, Array<{ to: string, amount: number, timestamp: number }>> = {};
    
    transactions.forEach(tx => {
      const fromId = tx.fromAccountId;
      const toId = tx.toAccountId;
      
      if (!graph[fromId]) graph[fromId] = [];
      graph[fromId].push({
        to: toId,
        amount: tx.amount,
        timestamp: tx.timestamp,
      });
    });

    // Detect circular patterns (simple 3-node cycles)
    const circularPatterns = [];
    
    for (const accountId of Object.keys(graph)) {
      const neighbors = graph[accountId] || [];
      
      for (const neighbor1 of neighbors) {
        const secondLevelNeighbors = graph[neighbor1.to] || [];
        
        for (const neighbor2 of secondLevelNeighbors) {
          const thirdLevelNeighbors = graph[neighbor2.to] || [];
          
          // Check if there's a path back to original account
          const backToOriginal = thirdLevelNeighbors.find(n => n.to === accountId);
          
          if (backToOriginal) {
            const totalAmount = neighbor1.amount + neighbor2.amount + backToOriginal.amount;
            const avgAmount = totalAmount / 3;
            
            // Flag if amounts are similar (potential money laundering)
            const amountVariance = Math.max(
              Math.abs(neighbor1.amount - avgAmount),
              Math.abs(neighbor2.amount - avgAmount),
              Math.abs(backToOriginal.amount - avgAmount)
            ) / avgAmount;
            
            if (amountVariance < 0.1) { // Less than 10% variance
              circularPatterns.push({
                accounts: [accountId, neighbor1.to, neighbor2.to],
                amounts: [neighbor1.amount, neighbor2.amount, backToOriginal.amount],
                riskScore: Math.min(100, avgAmount / 100), // Higher amounts = higher risk
                pattern: "circular_transfer",
              });
            }
          }
        }
      }
    }

    return circularPatterns;
  },
});

export const analyzeVelocityAnomalies = query({
  args: {},
  handler: async (ctx) => {
    const accounts = await ctx.db.query("accounts").collect();
    const velocityAnomalies = [];

    for (const account of accounts) {
      // Get transactions from last 24 hours
      const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
      const recentTransactions = await ctx.db
        .query("transactions")
        .withIndex("by_from_account", (q) => q.eq("fromAccountId", account._id))
        .filter((q) => q.gt(q.field("timestamp"), oneDayAgo))
        .collect();

      if (recentTransactions.length > 0) {
        const totalAmount = recentTransactions.reduce((sum, tx) => sum + tx.amount, 0);
        const avgTransactionSize = totalAmount / recentTransactions.length;
        
        // Calculate velocity metrics
        const transactionCount = recentTransactions.length;
        const velocityScore = (transactionCount * avgTransactionSize) / account.balance;

        // Flag high velocity accounts
        if (velocityScore > 0.5 || transactionCount > 5) {
          velocityAnomalies.push({
            accountId: account._id,
            accountNumber: account.accountNumber,
            accountHolder: account.accountHolder,
            transactionCount,
            totalAmount,
            avgTransactionSize,
            velocityScore,
            riskLevel: velocityScore > 1 ? "high" : velocityScore > 0.7 ? "medium" : "low",
          });
        }
      }
    }

    return velocityAnomalies.sort((a, b) => b.velocityScore - a.velocityScore);
  },
});

export const getNetworkAnalysis = query({
  args: {},
  handler: async (ctx) => {
    const transactions = await ctx.db.query("transactions").collect();
    const accounts = await ctx.db.query("accounts").collect();

    // Create network nodes and edges for visualization
    const nodes = accounts.map(account => ({
      id: account._id,
      label: account.accountHolder,
      accountNumber: account.accountNumber,
      balance: account.balance,
      riskScore: account.riskScore,
      size: Math.max(10, Math.min(50, account.balance / 1000)), // Node size based on balance
    }));

    const edges = transactions.map(tx => ({
      from: tx.fromAccountId,
      to: tx.toAccountId,
      amount: tx.amount,
      riskLevel: tx.riskLevel,
      isFlagged: tx.isFlagged,
      timestamp: tx.timestamp,
      width: Math.max(1, Math.min(10, tx.amount / 1000)), // Edge width based on amount
    }));

    // Calculate network statistics
    const totalTransactions = transactions.length;
    const totalVolume = transactions.reduce((sum, tx) => sum + tx.amount, 0);
    const flaggedTransactions = transactions.filter(tx => tx.isFlagged).length;
    const avgTransactionSize = totalVolume / totalTransactions;

    return {
      nodes,
      edges,
      statistics: {
        totalAccounts: accounts.length,
        totalTransactions,
        totalVolume,
        flaggedTransactions,
        avgTransactionSize,
        fraudRate: (flaggedTransactions / totalTransactions) * 100,
      },
    };
  },
});

export const resolveAlert = mutation({
  args: {
    alertId: v.id("fraudAlerts"),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.alertId, {
      isResolved: true,
    });
  },
});
