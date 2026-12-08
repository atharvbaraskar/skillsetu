import type {MetadataRoute} from 'next';
import {site} from '../content/catalog';
export default function robots():MetadataRoute.Robots {
  return {rules:{userAgent:'*',allow:'/',disallow:['/health','/api/']},sitemap:new URL('/sitemap.xml',site).href};
}
