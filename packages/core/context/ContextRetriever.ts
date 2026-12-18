export interface KnowledgeHit {
  text: string;
  /** 账号、密码、Cookie 标成敏感，不能进入模型上下文，也不能进检查点。 */
  sensitive?: boolean;
}

/** 需求文档、用例、源码索引、报告由业务包实现。core 只认这个端口。 */
export interface ExternalKnowledge {
  search(query: string): Promise<KnowledgeHit[]>;
}

export class ContextRetriever {
  constructor(private readonly knowledge: ExternalKnowledge) {}

  async retrieve(query: string): Promise<string[]> {
    const hits = await this.knowledge.search(query);
    return hits.filter((hit) => !hit.sensitive && hit.text.trim().length > 0).map((hit) => hit.text);
  }
}
