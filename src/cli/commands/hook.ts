/**
 * hook 命令
 * 安装 git hooks
 */

import { installHooks } from '../../hooks/install.js';

export async function hookCommand(action: string): Promise<number> {
  if (action !== 'install') {
    console.error(`错误: 未知的 hook 操作: ${action}`);
    console.error(`支持的操作: install`);
    return 2;
  }

  try {
    const result = installHooks();

    if (result.success) {
      console.log(`Git hooks 已安装:`);
      for (const hook of result.installed) {
        console.log(`  ${hook}`);
      }
      return 0;
    } else {
      console.error(`错误: ${result.error}`);
      return 2;
    }
  } catch (error) {
    console.error(`错误: ${error instanceof Error ? error.message : String(error)}`);
    return 2;
  }
}
