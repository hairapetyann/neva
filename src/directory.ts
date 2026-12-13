import type { DatabaseSync } from 'node:sqlite';
import { available } from './booking.ts';

export function directory(db: DatabaseSync, user: number) {
 const now=Date.now();
 const services=db.prepare(`
  WITH ratings AS (
   SELECT o.salon,round(avg(r.stars),1) score,count(*) total
   FROM visible_reviews r JOIN visits v ON v.id=r.visit JOIN openings o ON o.id=v.opening
   GROUP BY o.salon
  )
  SELECT s.id salon,s.name,s.address,e.id employee,e.name master,e.staff_key,e.specialty,
   p.id serviceId,p.title service,p.price,p.minutes,r.score,r.total,
   (SELECT max(id) FROM portfolio WHERE employee=e.id) photo
  FROM showcases c JOIN visible_salons s ON s.id=c.salon
  JOIN employees e ON e.salon=s.id JOIN services p ON p.employee=e.id
  LEFT JOIN ratings r ON r.salon=s.id
  WHERE c.published=1 AND p.archived=0 ORDER BY s.name,p.title,e.name
 `).all();
 const slots=db.prepare(`SELECT o.id,o.starts,o.price,(o.ends-o.starts)/60000 minutes,
  (SELECT p.id FROM services p JOIN employees e ON e.id=p.employee
   WHERE e.salon=o.salon AND e.staff_key=o.master AND p.title=o.service AND p.archived=0) serviceId
  ${available} AND s.owner<>? AND EXISTS(SELECT 1 FROM showcases WHERE salon=s.id AND published=1)
  ORDER BY o.starts`).all(now,now,user,user).filter(slot=>slot.serviceId!==null);
 return {services,slots,signedIn:!!user};
}
