import { searchMemory, listAllMemories, type MemoryEntry } from '../../memory/semantic-memory.js';

export async function findRelevantMemories(
  userId: string,
  query: string,
  limit = 5
): Promise<MemoryEntry[]> {
  return searchMemory(userId, query, limit);
}

export async function getAllUserMemories(userId: string): Promise<MemoryEntry[]> {
  return listAllMemories(userId);
}
