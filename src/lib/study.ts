export const optical = '一条消息经过光模块时发生了什么';
export const jobs = '成都光电岗位与两校毕业去向';
export const explore = '光电求职与行业探索';
export function topic(id:string,domain:string){
  return id.includes('/光电就业/')?'光电与就业':domain;
}
