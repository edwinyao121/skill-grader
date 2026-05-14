import { describe, it, expect } from 'vitest';
import { program } from '../../../src/cli/index.js';

describe('CLI program', () => {
  it('应注册所有子命令', () => {
    const commands = program.commands.map((cmd) => cmd.name());
    expect(commands).toContain('run');
    expect(commands).toContain('scan');
    expect(commands).toContain('case');
    expect(commands).toContain('report');
    expect(commands).toContain('history');
    expect(commands).toContain('lint');
    expect(commands).toContain('init');
    expect(commands).toContain('init-skill');
    expect(commands).toContain('hook');
  });

  it('--help 应包含所有子命令', () => {
    const helpText = program.helpInformation();
    expect(helpText).toContain('run');
    expect(helpText).toContain('scan');
    expect(helpText).toContain('case');
    expect(helpText).toContain('report');
    expect(helpText).toContain('history');
    expect(helpText).toContain('lint');
    expect(helpText).toContain('init');
    expect(helpText).toContain('init-skill');
    expect(helpText).toContain('hook');
  });

  it('应包含版本号', () => {
    expect(program.version()).toBe('0.1.0');
  });
});
