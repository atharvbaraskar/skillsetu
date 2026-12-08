import type {MetadataRoute} from 'next';
export default function manifest():MetadataRoute.Manifest {
  return {name:'SkillSetu',short_name:'SkillSetu',start_url:'/en',scope:'/',display:'standalone',background_color:'#faf7f1',theme_color:'#194b90',icons:[192,512].map(size=>({src:'/brand/icon-'+size+'.png',sizes:size+'x'+size,type:'image/png'}))};
}
