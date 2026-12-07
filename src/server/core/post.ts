import { reddit } from '@devvit/web/server';

export const createPost = async () => {
  return await reddit.submitCustomPost({
    title: 'Tebak Kata Harian — Daily 5-Letter Word Puzzle',
  });
};
