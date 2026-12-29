import type { PoolConnection, RowDataPacket } from "mysql2/promise";

export const courseBadges=["WSQ","CASL","SkillsFuture Credit","PSEA","UTAP","IBF","HRDF","SFEC","Absentee Payroll","MCES","Free AI Subscription"];
export async function syncCourseBadges(conn:PoolConnection,productId:number,sku:string,enabled:boolean,submitted:string[]) {
  const badges=new Set(submitted.filter((name)=>courseBadges.includes(name)));
  if(enabled && /^TGS-/i.test(sku) && (badges.has("WSQ") || badges.has("CASL")) && !badges.has("IBF")) {
    for(const tag of ["SkillsFuture Credit","SFEC","PSEA"]) badges.add(tag);
  }
  const [available]=await conn.query<RowDataPacket[]>("SELECT tag_id,name FROM tag WHERE status=1 AND name IN (?) ORDER BY tag_id FOR UPDATE",[courseBadges]);
  const [stores]=await conn.query<RowDataPacket[]>(`SELECT s.store_id FROM core_store s JOIN catalog_product_website w
    ON w.website_id=s.website_id AND w.product_id=? WHERE s.store_id>0 AND s.is_active=1`,[productId]);
  if(!available.length || !stores.length)return;
  const tagIds=available.map((tag)=>Number(tag.tag_id)), storeIds=stores.map((s)=>Number(s.store_id));
  const names=new Map(available.map((tag)=>[Number(tag.tag_id),String(tag.name)]));
  const [rows]=await conn.query<RowDataPacket[]>("SELECT tag_id,store_id FROM tag_relation WHERE product_id=? AND tag_id IN (?) AND store_id IN (?)",
    [productId,tagIds,storeIds]);
  const current=new Set(rows.map((r)=>r.tag_id+"|"+r.store_id));
  for(const tag of tagIds) for(const store of storeIds) {
    const selected=badges.has(names.get(tag)??""), exists=current.has(tag+"|"+store);
    if(selected===exists)continue;
    if(selected) await conn.query(`INSERT INTO tag_relation (tag_id,product_id,store_id,active,created_at)
      VALUES (?,?,?,1,UTC_TIMESTAMP())`,[tag,productId,store]);
    else await conn.query("DELETE FROM tag_relation WHERE tag_id=? AND product_id=? AND store_id=?",[tag,productId,store]);
    const [[count]]=await conn.query<RowDataPacket[]>(`SELECT COUNT(DISTINCT product_id) products,COUNT(*) uses_count,
      COUNT(DISTINCT customer_id) customers FROM tag_relation WHERE tag_id=? AND store_id=?`,[tag,store]);
    if(!count.products) await conn.query("DELETE FROM tag_summary WHERE tag_id=? AND store_id=?",[tag,store]);
    else await conn.query(`INSERT INTO tag_summary (tag_id,store_id,products,uses,customers,popularity) VALUES (?,?,?,?,?,?)
      ON DUPLICATE KEY UPDATE products=VALUES(products),uses=VALUES(uses),customers=VALUES(customers),popularity=VALUES(popularity)`,
    [tag,store,count.products,count.uses_count,count.customers,count.products]);
  }
}

