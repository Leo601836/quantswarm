#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
QuantSwarm 项目验收 Subagent
用途：自动化检验项目中所有任务交付情况
作者：AI Assistant
日期：2026-06-23
"""

import os
import sys
import json
import re
from pathlib import Path
from datetime import datetime
from typing import Dict, List, Tuple, Optional
from dataclasses import dataclass, asdict
from enum import Enum


class CheckStatus(Enum):
    PASS = "通过"
    FAIL = "失败"
    WARN = "警告"
    SKIP = "跳过"


@dataclass
class CheckResult:
    category: str
    item: str
    status: CheckStatus
    detail: str
    suggestion: str = ""


class QuantSwarmAcceptanceAgent:
    """QuantSwarm 项目验收代理"""

    def __init__(self, project_path: str):
        self.project_path = Path(project_path)
        self.results: List[CheckResult] = []
        self.report_path = self.project_path / "acceptance_report.md"

    # ===========================
    # 1. 文件结构验收
    # ===========================
    def check_file_structure(self) -> None:
        """检查项目文件结构完整性"""
        required_files = {
            "quantswarm_demo.html": "主 Demo 文件（改进版LLM分析）",
            "index2.html": "备用 Demo 文件",
        }

        for filename, desc in required_files.items():
            filepath = self.project_path / filename
            if filepath.exists():
                size = filepath.stat().st_size
                self.results.append(CheckResult(
                    category="文件结构",
                    item=filename,
                    status=CheckStatus.PASS,
                    detail=f"文件存在，大小: {size / 1024:.1f} KB",
                    suggestion=""
                ))
            else:
                self.results.append(CheckResult(
                    category="文件结构",
                    item=filename,
                    status=CheckStatus.FAIL,
                    detail="文件缺失",
                    suggestion=f"请确保 {filename} ({desc}) 存在于项目目录"
                ))

    # ===========================
    # 2. HTML 基础结构验收
    # ===========================
    def check_html_structure(self) -> None:
        """检查 HTML 文件基础结构"""
        html_file = self.project_path / "quantswarm_demo.html"
        if not html_file.exists():
            self.results.append(CheckResult(
                category="HTML结构",
                item="文件存在性",
                status=CheckStatus.FAIL,
                detail="quantswarm_demo.html 不存在，无法检查结构",
                suggestion="确保主文件存在"
            ))
            return

        content = html_file.read_text(encoding='utf-8')

        # 检查基础标签
        required_tags = [
            ("<!DOCTYPE html>", "文档类型声明"),
            ("<html lang=\"zh-CN\">", "HTML语言属性"),
            ("<meta charset=\"UTF-8\">", "字符编码"),
            ("<meta name=\"viewport\"", "视口设置"),
            ("<title>", "页面标题"),
            ("<script src=\"https://cdn.tailwindcss.com\"></script>", "Tailwind CSS"),
            ("<script src=\"https://cdn.jsdelivr.net/npm/chart.js\"></script>", "Chart.js"),
        ]

        for tag, desc in required_tags:
            if tag in content:
                self.results.append(CheckResult(
                    category="HTML结构",
                    item=desc,
                    status=CheckStatus.PASS,
                    detail=f"找到 {tag[:50]}...",
                    suggestion=""
                ))
            else:
                self.results.append(CheckResult(
                    category="HTML结构",
                    item=desc,
                    status=CheckStatus.FAIL,
                    detail=f"未找到 {tag[:50]}...",
                    suggestion=f"确保包含 {desc}"
                ))

    # ===========================
    # 3. 核心功能模块验收
    # ===========================
    def check_core_modules(self) -> None:
        """检查核心功能模块是否完整"""
        html_file = self.project_path / "quantswarm_demo.html"
        if not html_file.exists():
            return

        content = html_file.read_text(encoding='utf-8')

        modules = [
            ("tab-cognition", "认知转译台 Tab"),
            ("tab-sentiment", "情绪节点雷达 Tab"),
            ("tab-strategy", "策略孵化器 Tab"),
            ("tab-cross", "跨市场验证室 Tab"),
            ("tab-tools", "交易工具表达实验室 Tab"),
            ("tab-guard", "模拟策略守护台 Tab"),
            ("tab-settings", "设置 Tab"),
        ]

        for module_id, desc in modules:
            if module_id in content:
                self.results.append(CheckResult(
                    category="核心模块",
                    item=desc,
                    status=CheckStatus.PASS,
                    detail=f"模块 {module_id} 存在",
                    suggestion=""
                ))
            else:
                self.results.append(CheckResult(
                    category="核心模块",
                    item=desc,
                    status=CheckStatus.FAIL,
                    detail=f"模块 {module_id} 缺失",
                    suggestion=f"确保包含 {desc} 模块"
                ))

    # ===========================
    # 4. LLM 分析模块验收（重点）
    # ===========================
    def check_llm_analysis_module(self) -> None:
        """检查 LLM 分析模块的改进是否到位"""
        html_file = self.project_path / "quantswarm_demo.html"
        if not html_file.exists():
            return

        content = html_file.read_text(encoding='utf-8')

        # 检查改进点
        improvements = [
            ("FEW_SHOT_EXAMPLES", "Few-shot 示例", "增加示例帮助 LLM 理解输出格式"),
            ("buildSystemPrompt", "详细 System Prompt", "详细的 Prompt 结构，包含字段说明"),
            ("robustJSONParse", "增强 JSON 解析", "处理 markdown 代码块、注释、尾逗号等"),
            ("validateParsedResult", "输出校验", "检查必要字段、类型转换"),
            ("temperature: 0.1", "低 temperature", "降低输出随机性，提高一致性"),
            ("for (let attempt = 0; attempt < 2; attempt++)", "自动重试机制", "LLM 调用失败时自动重试"),
            ("usedSource = 'LLM'", "来源标记", "显示结果来源（LLM/模拟LLM）"),
            ("usedSource = '模拟LLM'", "Fallback 透明", "明确提示用户当前使用模拟解析"),
        ]

        for keyword, desc, purpose in improvements:
            if keyword in content:
                self.results.append(CheckResult(
                    category="LLM分析模块",
                    item=desc,
                    status=CheckStatus.PASS,
                    detail=f"找到改进: {purpose}",
                    suggestion=""
                ))
            else:
                self.results.append(CheckResult(
                    category="LLM分析模块",
                    item=desc,
                    status=CheckStatus.FAIL,
                    detail=f"未找到改进: {purpose}",
                    suggestion=f"确保已实现 {desc}"
                ))

        # 检查 Prompt 质量
        prompt_start = content.find("function buildSystemPrompt()")
        if prompt_start > 0:
            prompt_section = content[prompt_start:prompt_start + 2000]
            if "【示例1】" in prompt_section and "【示例2】" in prompt_section:
                self.results.append(CheckResult(
                    category="LLM分析模块",
                    item="Few-shot 示例完整性",
                    status=CheckStatus.PASS,
                    detail="包含至少2个 Few-shot 示例",
                    suggestion=""
                ))
            else:
                self.results.append(CheckResult(
                    category="LLM分析模块",
                    item="Few-shot 示例完整性",
                    status=CheckStatus.WARN,
                    detail="Few-shot 示例可能不完整",
                    suggestion="建议增加至少2个完整的输入/输出示例"
                ))

    # ===========================
    # 5. API 集成验收
    # ===========================
    def check_api_integration(self) -> None:
        """检查 API 集成配置"""
        html_file = self.project_path / "quantswarm_demo.html"
        if not html_file.exists():
            return

        content = html_file.read_text(encoding='utf-8')

        api_checks = [
            ("openrouter.ai/api/v1/chat/completions", "OpenRouter API"),
            ("api.openai.com/v1/chat/completions", "OpenAI API"),
            ("localStorage.getItem('qs_api_key')", "API Key 本地存储"),
            ("localStorage.getItem('qs_api_provider')", "API Provider 本地存储"),
            ("localStorage.getItem('qs_model')", "Model 本地存储"),
        ]

        for keyword, desc in api_checks:
            if keyword in content:
                self.results.append(CheckResult(
                    category="API集成",
                    item=desc,
                    status=CheckStatus.PASS,
                    detail=f"找到 {desc} 配置",
                    suggestion=""
                ))
            else:
                self.results.append(CheckResult(
                    category="API集成",
                    item=desc,
                    status=CheckStatus.FAIL,
                    detail=f"未找到 {desc} 配置",
                    suggestion=f"确保包含 {desc}"
                ))

    # ===========================
    # 6. 数据获取模块验收
    # ===========================
    def check_data_fetching(self) -> None:
        """检查数据获取功能"""
        html_file = self.project_path / "quantswarm_demo.html"
        if not html_file.exists():
            return

        content = html_file.read_text(encoding='utf-8')

        data_checks = [
            ("yfin.dev/api/v1/stock/chart", "yfin.dev 数据源"),
            ("generateMockData", "模拟数据生成"),
            ("fetchRealData", "真实数据获取函数"),
        ]

        for keyword, desc in data_checks:
            if keyword in content:
                self.results.append(CheckResult(
                    category="数据获取",
                    item=desc,
                    status=CheckStatus.PASS,
                    detail=f"找到 {desc}",
                    suggestion=""
                ))
            else:
                self.results.append(CheckResult(
                    category="数据获取",
                    item=desc,
                    status=CheckStatus.FAIL,
                    detail=f"未找到 {desc}",
                    suggestion=f"确保包含 {desc}"
                ))

    # ===========================
    # 7. 回测引擎验收
    # ===========================
    def check_backtest_engine(self) -> None:
        """检查回测引擎功能"""
        html_file = self.project_path / "quantswarm_demo.html"
        if not html_file.exists():
            return

        content = html_file.read_text(encoding='utf-8')

        backtest_checks = [
            ("function runBacktest", "回测执行函数"),
            ("calculateATR", "ATR 计算"),
            ("calculateRSI", "RSI 计算"),
            ("calculateMA", "均线计算"),
            ("calculateMACD", "MACD 计算"),
            ("trailingStop", "追踪止损逻辑"),
            ("btTotalReturn", "收益率显示"),
            ("btSharpe", "夏普比率显示"),
            ("btMaxDrawdown", "最大回撤显示"),
            ("btWinRate", "胜率显示"),
        ]

        for keyword, desc in backtest_checks:
            if keyword in content:
                self.results.append(CheckResult(
                    category="回测引擎",
                    item=desc,
                    status=CheckStatus.PASS,
                    detail=f"找到 {desc}",
                    suggestion=""
                ))
            else:
                self.results.append(CheckResult(
                    category="回测引擎",
                    item=desc,
                    status=CheckStatus.FAIL,
                    detail=f"未找到 {desc}",
                    suggestion=f"确保包含 {desc}"
                ))

    # ===========================
    # 8. UI/UX 验收
    # ===========================
    def check_ui_ux(self) -> None:
        """检查 UI/UX 元素"""
        html_file = self.project_path / "quantswarm_demo.html"
        if not html_file.exists():
            return

        content = html_file.read_text(encoding='utf-8')

        ui_checks = [
            ("agent-dot", "Agent 状态指示器"),
            ("toast-container", "Toast 通知系统"),
            ("progress-bar", "进度条组件"),
            ("metric-card", "指标卡片"),
            ("market-badge", "市场标签"),
            ("symbol-chip", "标的芯片"),
            ("code-block", "代码块样式"),
            ("data-table", "数据表格"),
        ]

        for keyword, desc in ui_checks:
            if keyword in content:
                self.results.append(CheckResult(
                    category="UI/UX",
                    item=desc,
                    status=CheckStatus.PASS,
                    detail=f"找到 {desc}",
                    suggestion=""
                ))
            else:
                self.results.append(CheckResult(
                    category="UI/UX",
                    item=desc,
                    status=CheckStatus.WARN,
                    detail=f"未找到 {desc}",
                    suggestion=f"建议包含 {desc} 以提升用户体验"
                ))

    # ===========================
    # 9. 代码质量验收
    # ===========================
    def check_code_quality(self) -> None:
        """检查代码质量"""
        html_file = self.project_path / "quantswarm_demo.html"
        if not html_file.exists():
            return

        content = html_file.read_text(encoding='utf-8')
        lines = content.split('\n')

        # 检查代码行数
        line_count = len(lines)
        if line_count > 1000:
            self.results.append(CheckResult(
                category="代码质量",
                item="文件行数",
                status=CheckStatus.PASS,
                detail=f"文件共 {line_count} 行，规模合理",
                suggestion=""
            ))
        else:
            self.results.append(CheckResult(
                category="代码质量",
                item="文件行数",
                status=CheckStatus.WARN,
                detail=f"文件仅 {line_count} 行，可能功能不完整",
                suggestion="检查是否有功能缺失"
            ))

        # 检查注释
        comment_count = sum(1 for line in lines if '//' in line or '/*' in line)
        if comment_count > 20:
            self.results.append(CheckResult(
                category="代码质量",
                item="代码注释",
                status=CheckStatus.PASS,
                detail=f"找到 {comment_count} 处注释",
                suggestion=""
            ))
        else:
            self.results.append(CheckResult(
                category="代码质量",
                item="代码注释",
                status=CheckStatus.WARN,
                detail=f"仅 {comment_count} 处注释，建议增加",
                suggestion="增加关键函数的注释说明"
            ))

        # 检查错误处理
        try_catch_count = content.count('try {') + content.count('try{')
        if try_catch_count > 5:
            self.results.append(CheckResult(
                category="代码质量",
                item="错误处理",
                status=CheckStatus.PASS,
                detail=f"找到 {try_catch_count} 处 try-catch 块",
                suggestion=""
            ))
        else:
            self.results.append(CheckResult(
                category="代码质量",
                item="错误处理",
                status=CheckStatus.WARN,
                detail=f"仅 {try_catch_count} 处 try-catch 块",
                suggestion="增加错误处理以提高健壮性"
            ))

    # ===========================
    # 10. 性能与安全验收
    # ===========================
    def check_performance_security(self) -> None:
        """检查性能与安全"""
        html_file = self.project_path / "quantswarm_demo.html"
        if not html_file.exists():
            return

        content = html_file.read_text(encoding='utf-8')

        # 检查 API Key 是否硬编码
        hardcoded_key_pattern = r'(sk-[a-zA-Z0-9]{20,})'
        hardcoded_keys = re.findall(hardcoded_key_pattern, content)
        if hardcoded_keys:
            self.results.append(CheckResult(
                category="安全",
                item="API Key 硬编码",
                status=CheckStatus.FAIL,
                detail=f"发现 {len(hardcoded_keys)} 处硬编码 API Key",
                suggestion="立即移除硬编码的 API Key，使用 localStorage 存储"
            ))
        else:
            self.results.append(CheckResult(
                category="安全",
                item="API Key 硬编码",
                status=CheckStatus.PASS,
                detail="未发现硬编码 API Key",
                suggestion=""
            ))

        # 检查是否使用 HTTPS
        if 'http://' in content.replace('https://', ''):
            self.results.append(CheckResult(
                category="安全",
                item="HTTP 协议",
                status=CheckStatus.WARN,
                detail="发现使用 HTTP 协议的链接",
                suggestion="建议全部使用 HTTPS"
            ))
        else:
            self.results.append(CheckResult(
                category="安全",
                item="HTTP 协议",
                status=CheckStatus.PASS,
                detail="所有外部链接均使用 HTTPS",
                suggestion=""
            ))

    # ===========================
    # 生成报告
    # ===========================
    def generate_report(self) -> str:
        """生成验收报告"""
        report_lines = [
            "# QuantSwarm 项目验收报告",
            "",
            f"**验收时间**: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
            f"**项目路径**: {self.project_path}",
            "",
            "## 验收概览",
            "",
        ]

        # 统计
        status_counts = {status: 0 for status in CheckStatus}
        for result in self.results:
            status_counts[result.status] += 1

        report_lines.extend([
            f"| 状态 | 数量 |",
            f"|------|------|",
            f"| 通过 | {status_counts[CheckStatus.PASS]} |",
            f"| 失败 | {status_counts[CheckStatus.FAIL]} |",
            f"| 警告 | {status_counts[CheckStatus.WARN]} |",
            f"| 跳过 | {status_counts[CheckStatus.SKIP]} |",
            "",
        ])

        # 按分类分组
        categories = {}
        for result in self.results:
            if result.category not in categories:
                categories[result.category] = []
            categories[result.category].append(result)

        for category, items in categories.items():
            report_lines.extend([
                f"## {category}",
                "",
                f"| 项目 | 状态 | 详情 | 建议 |",
                f"|------|------|------|------|",
            ])
            for item in items:
                status_emoji = {
                    CheckStatus.PASS: "✅",
                    CheckStatus.FAIL: "❌",
                    CheckStatus.WARN: "⚠️",
                    CheckStatus.SKIP: "⏭️"
                }[item.status]
                report_lines.append(
                    f"| {item.item} | {status_emoji} {item.status.value} | {item.detail} | {item.suggestion} |"
                )
            report_lines.append("")

        # 总结
        total = len(self.results)
        passed = status_counts[CheckStatus.PASS]
        failed = status_counts[CheckStatus.FAIL]
        warned = status_counts[CheckStatus.WARN]

        report_lines.extend([
            "## 验收结论",
            "",
        ])

        if failed == 0 and warned == 0:
            report_lines.append("🎉 **全部通过**：项目所有检查项均通过，可以交付。")
        elif failed == 0:
            report_lines.append(f"⚠️ **基本通过**：{passed}/{total} 项通过，{warned} 项警告。建议处理警告后交付。")
        else:
            report_lines.append(f"❌ **未通过**：{failed} 项失败，{warned} 项警告。请修复失败项后重新验收。")

        report_lines.extend([
            "",
            "## 改进建议",
            "",
        ])

        # 收集所有建议
        suggestions = [r for r in self.results if r.suggestion]
        if suggestions:
            for i, result in enumerate(suggestions, 1):
                report_lines.append(f"{i}. **{result.category} - {result.item}**: {result.suggestion}")
        else:
            report_lines.append("暂无改进建议。")

        report_lines.extend([
            "",
            "---",
            "*本报告由 QuantSwarm 验收 Subagent 自动生成*",
        ])

        return '\n'.join(report_lines)

    # ===========================
    # 运行全部检查
    # ===========================
    def run_all_checks(self) -> None:
        """运行所有验收检查"""
        print("🔍 开始 QuantSwarm 项目验收...")
        print("=" * 50)

        checks = [
            ("文件结构检查", self.check_file_structure),
            ("HTML 结构检查", self.check_html_structure),
            ("核心模块检查", self.check_core_modules),
            ("LLM 分析模块检查", self.check_llm_analysis_module),
            ("API 集成检查", self.check_api_integration),
            ("数据获取检查", self.check_data_fetching),
            ("回测引擎检查", self.check_backtest_engine),
            ("UI/UX 检查", self.check_ui_ux),
            ("代码质量检查", self.check_code_quality),
            ("性能与安全检查", self.check_performance_security),
        ]

        for name, check_func in checks:
            print(f"\n📋 {name}...")
            try:
                check_func()
                print(f"   ✅ {name} 完成")
            except Exception as e:
                print(f"   ❌ {name} 出错: {e}")
                self.results.append(CheckResult(
                    category="系统错误",
                    item=name,
                    status=CheckStatus.FAIL,
                    detail=f"检查过程异常: {str(e)}",
                    suggestion="请检查代码文件是否完整"
                ))

        print("\n" + "=" * 50)
        print("✅ 所有检查完成，正在生成报告...")

        # 生成并保存报告
        report = self.generate_report()
        self.report_path.write_text(report, encoding='utf-8')
        print(f"📄 报告已保存至: {self.report_path}")

        # 打印摘要
        status_counts = {status: 0 for status in CheckStatus}
        for result in self.results:
            status_counts[result.status] += 1

        print(f"\n📊 验收结果摘要:")
        print(f"   ✅ 通过: {status_counts[CheckStatus.PASS]}")
        print(f"   ❌ 失败: {status_counts[CheckStatus.FAIL]}")
        print(f"   ⚠️ 警告: {status_counts[CheckStatus.WARN]}")
        print(f"   ⏭️ 跳过: {status_counts[CheckStatus.SKIP]}")

        if status_counts[CheckStatus.FAIL] == 0:
            print(f"\n🎉 验收通过！项目可以交付。")
        else:
            print(f"\n❌ 验收未通过，请修复失败项后重新运行验收。")


def main():
    """主函数"""
    # 获取项目路径
    if len(sys.argv) > 1:
        project_path = sys.argv[1]
    else:
        # 默认使用当前目录
        project_path = os.path.dirname(os.path.abspath(__file__))

    print(f"📁 项目路径: {project_path}")

    # 创建验收代理并运行
    agent = QuantSwarmAcceptanceAgent(project_path)
    agent.run_all_checks()


if __name__ == "__main__":
    main()
