/** Pure data shared by the two hosts and their editor. CDP receives only projected colours. */
export const paletteRoles = Object.freeze([
    'bg', 'paper', 'pane', 'ink', 'sub', 'muted', 'line', 'track',
    'accent', 'soft', 'highlight', 'meter', 'short', 'week', 'bar', 'selected',
    'focus', 'ok', 'retry', 'fail', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6',
    'stripe', 'warning', 'critical', 'unknown', 'ring', 'inner', 'outer',
] as const);

export type PaletteMode = 'light' | 'dark';
export type PaletteRole = typeof paletteRoles[number];
export type PaletteColors = Record<PaletteRole, string>;
export type PaletteOverrides = Partial<PaletteColors>;
export interface PaletteDraft { base: string; light: PaletteOverrides; dark: PaletteOverrides }
export interface PaletteItem extends PaletteDraft { id: string; name: string }
export interface PaletteProfile { v: 1; rev: number; activeId: string; items: PaletteItem[] }
export interface PaletteView extends PaletteDraft { rev: number; activeId: string }
export interface PalettePreset {
    readonly id: string;
    readonly no: number;
    readonly name: string;
    readonly group: string;
    readonly light: PaletteColors;
    readonly dark: PaletteColors;
}
export type PaletteMutation =
    | { op: 'apply'; id: string }
    | { op: 'save'; item: PaletteItem; apply: boolean }
    | { op: 'delete'; id: string };

// Keep semantic states out of every write path, including transfers and previews.
export const paletteEditableRoles: readonly PaletteRole[] = Object.freeze(paletteRoles.filter(
    role => !['ok', 'retry', 'fail', 'warning', 'critical', 'unknown'].includes(role),
));

const defaultId = 'pop';
const columns = [
    'bg', 'paper', 'pane', 'line', 'track', 'c0',
    'muted', 'ok', 'retry', 'stripe', 'warning', 'critical', 'unknown',
    'accent', 'soft', 'meter', 'short', 'week', 'bar', 'selected', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6',
] as const;
const common = [
    { ink: '#191A1C', sub: '#45474A', focus: '#28292C', fail: '#B5223D' },
    { ink: '#F6F6F6', sub: '#D2D4D6', focus: '#F9F9F9', fail: '#FF92A0' },
];

// Final reference values in catalogue order. Each column is RRGGBB light then dark.
// Lines group surfaces, text/states, and charts. The highlight selector only decodes
// the original colour, so later edits to ink or accent do not also change highlight.
const rows: [id: string, name: string, group: string, highlight: 'ink' | 'accent', pairs: string][] = [
    ['silver', '银灰', '起点', 'ink',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716C6E71A3A6AA9D5700FFC14FC51229FF838A63656BAEAFB5' +
        '343537EFEFF0E8E9EB38393B74777ABFC2C6818487D6D8DB56595D94989C828487A1A4A9494C50ECEDEF565A5ED6D8DB876A46CCB69934363A9A9DA1397597A2C3D36E6E71EEEFF0854D63C59CA9'],
    ['pop', '白底彩色', '起点', 'ink',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716C6E71A3A6AA9D5700FFC14FC51229FF838A63656BAEAFB5' +
        '242426F3F3F3EBECEE38393C0090B53CD4FC0090B53EDCFFD93380FF70AFB17B00FFCA36A84672FF8CC4007B9B31CEFFDA257BFF68AB946800FFCB33565B62EEF0F45A7A00ABD746A03965D69AAA'],
    ['gold', '金黄', '起点', 'ink',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EFFF4BA3D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD071737578A3A6AAA25A00FFC14FC51229FF838A63656BAEAFB5' +
        '594600FFDA39FFF2A1403916BC7E00FFD223BD7E00FFD33665686BA2A5AAB38200F1B913785800FFF1949A7000FFD32B515357D7D8DA9E480CF9A4493878837ECBD9757573A1A3A6AE5177F198B8'],
    ['rose', '玫瑰粉', '起点', 'ink',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716C6E71A3A6AA9D5700FFC14FC51229FF838A63656BAEAFB5' +
        '302D2FF5F3F4FFE6F1472939EA327DFF77ADDF2871FF75A752565DB8BABE87848AA6A5ACC51E63FF9AC1D42772FF71B157595DC8CACF8D6B00F0C957A75476D79CA730798E68D1E66E6E729B9DA3'],
    ['cyan', '亮青灰', '起点', 'accent',
        'F5FDFE14181AF5FDFE1C2124DEF8FD1B2B30CED5D54C5052DFE6E73D4144EFF0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716A6C6FA3A6AA9A5500FFC14FC51229FF898F63656BAEAFB5' +
        '0066815DE2FFD9F6FF173D49038EB020CEFD007D9F47D8FF808389ADAEB581838893969C006F9050E7FF00799B40D1FF61646AC1C3C69D6104F2C55C155A507FB8A9BE4573FF82AE383A3FEBEDEF'],
    ['lime', '青柠烟灰', '起点', 'ink',
        'FCFEF5171816FCFEF520221FF5FCE0292E1FD4D5CE4F504EE5E7DF40423FEFF0EF333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716B6D70A3A6AA9B5600FFC14FC51229FF8B9163656BAEAFB5' +
        '466200CAFA51E8F9B3333F1862656AB9BCC05E6266ABB0B66F8F00BFF637718E00ADDF26425800E3FF915B7800BFF73D43454AB1B4B99D6300FBC25336778A5DC2DB716D61E1DBC7AD476FFF90B4'],
    ['blossom', '樱花纸', '清透', 'accent',
        'FEF6FA19181BFEF6FA232125FDECF530282FD5CFD2515053E7E0E4434145F0EFEF333436' +
        '5F6166B1B4BA226E4388DBA8875600FFD07165676AA3A6AA935100FFC14FC21228FF8C92606167AEAFB5' +
        '732347F09DBEF2D5E33A2631C64F86F69FC9C64F86F69FC94D5056DBDDE29D6377D694AE932459EB70A4AC4575F69FC94D5056DBDDE28C586AD694AE5B6C4FA7BE8E806231D2B475932459ED7BAB'],
    ['ice', '冰水', '清透', 'ink',
        'F5FCFF17191CF5FCFF202327EBF9FF272E34CED4D64F5154DFE5E8404346EFEFF0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716A6D70A3A6AA995500FFC14FC51229FF8E9463656BAEAFB5' +
        '242529ECEDEFE4F7FF2F3D45367D9B99DEFA074E7669C7FAE51986FF72BC367D9B99DEFA074E7669C7FA32759199DEFAE31985FF72BC074E7669C7FA9E6000FFB1314D5056DBDDE2007E5C46E6A0'],
    ['lemon', '柠檬水', '清透', 'ink',
        'FFFEEA1A1A16FFFEEA24241EFFFDD331301DD6D5C552524DE8E7D544443FF0F0EE333435' +
        '62656AB1B4BA23724588DBA8875600FFD0716B6D70A3A6AA9B5600FFC14FC51229FF909663656BAFB0B5' +
        '2A6410A4E978DFF6CD2C3D22418E2480D848A37F00FFDC282866446CD197A27F00F1CD002866446CD1973A7E2080D848896A00FFDC282866446CD197A45B2FF69C664D5056DBDDE20076BD40B9FF'],
    ['peach', '蜜桃', '清透', 'accent',
        'FFF6F11A1818FFF6F1242121FFEDE2312825D6CFCA525050E8E0DB444141F0EFEE333436' +
        '626469B1B4BA23724588DBA8875600FFD071686A6DA3A6AA965400FFC14FC51229FF8B9163646AAEAFB5' +
        '512F24E7B496EFDED6372C28D05E36FF9D73B71455FF5B9F367D9B99DEFAD05E36FF9D734D5056DBDDE2B1502EFF9D73B71455FF6FAA31738E99DEFA724334D794765E7052A7BE8E9B5E00FFB131'],
    ['pear', '青梨', '清透', 'ink',
        'FAFEEC181A16FAFEEC22241FF5FDD72C311FD2D5C650524EE4E7D742443FEFF0EE333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716B6D70A3A6AA9A5600FFC14FC51229FF8F9563656BAEAFB5' +
        '1C4A3295DFACD3EEDE23382E6C8F00C1F629418E2480D848D66100FF932D797D85A4A8B22866446CD1975B7800C1F629B85300FF932D2866446CD197696D74A4A8B2E51986FF72BC074E7669C7FA'],
    ['shell', '贝壳', '清透', 'ink',
        'FDFAF4191918FDFAF4232322FBF4E82F2C27D5D2CD515150E6E4DE434342F0EFEF333436' +
        '606267B1B4BA226F4388DBA8875600FFD07165676AA3A6AA935200FFC14FC31229FF8E94606268AEAFB5' +
        '003B6392D7FFC7E2EE1B2F39947239D2B475074E7669C7FAA45B2FF69C669D6377D694AE074E7669C7FA806231D2B475074E7669C7FA8C596AD694AE724334D7947600795946E6A04D5056DBDDE2'],
    ['polar', '极光', '冷调', 'accent',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716C6E71A3A6AA9D5700FFC14FC51229FF838A63656BAEAFB5' +
        '00545D66EEFAC8F8FA1B3E416D9100C1F629008E9B34E2ECE51986FF72BC008E9B34E2ECE51986FF72BC007E8A34E2ECE51986FF72BC5C7A00C1F629204BFF769CFF8B6C00FFDC284D5056DBDDE2'],
    ['cobalt', '电光蓝', '冷调', 'accent',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '5E6065B1B4BA226D4288DBA8865600FFD071626467A3A6AA915000FFC14FC01128FF838A5F6066AEAFB5' +
        '153FDD92AEFFCEDAFF202945204BFF769CFF204BFF769CFF9A7700FFDC28204BFF769CFF4D5056DBDDE2204BFF769CFF7D6100FFDC284D5056DBDDE2D2177BFF72BC00755646E6A0A94C00FF932D'],
    ['marine', '深海', '冷调', 'ink',
        'F5FAFC141619F5FAFC1C1F23DFEFF51C252CCED2D44C4E51DFE4E53D3F43EFEFEF333436' +
        '606267B1B4BA226F4388DBA8875600FFD07165676AA3A6AA935200FFC14FC31229FF858B606268AEAFB5' +
        '003B6392D7FFC7E2EE1B2F390089AC28D5FE074E7669C7FA797D85A4A8B2074E7669C7FA4D5056DBDDE2074E7669C7FA306F8A99DEFA4D5056DBDDE200795946E6A0816331D2B47564676EA4A8B2'],
    ['lake', '湖蓝', '冷调', 'accent',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716B6D70A3A6AA9C5600FFC14FC51229FF838A63656BAEAFB5' +
        '005F9F68C7FFCCEBFF1E35450089DC40B9FF0089DC40B9FFB71455FF5B9F367D9B99DEFA4D5056DBDDE20075BC40B9FFB71455FF66A5886834D2B4754D5056DBDDE23A7E2080D848B7522FFF9D73'],
    ['mint', '薄荷糖', '冷调', 'ink',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716C6E71A3A6AA9D5700FFC14FC51229FF838A63656BAEAFB5' +
        '242529ECEDEFD1FDE622423400976E46E6A000976E46E6A0E51986FF72BC0090B628D5FE2866446CD19700825E46E6A0E51986FF72BC007B9C28D5FEA16200FFB1313A7F2080D8484D5056DBDDE2'],
    ['tide', '蓝橙', '冷调', 'ink',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '606267B1B4BA226F4388DBA8875600FFD071646669A3A6AA935200FFC14FC31229FF838A606268AEAFB5' +
        '003B6392D7FFC7E2EE1B2F39CD5D00FF932D0083D240B9FFCD5D00FF932D797D85A4A8B2CD5D00FF932D074E7669C7FAAD4F00FF932D204BFF769CFF4D5056DBDDE2816400FFDC2800747F34E2EC'],
    ['orange', '鲜橙', '暖调', 'ink',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716C6E71A3A6AA9D5700FFC14FC51229FF838A63656BAEAFB5' +
        '242529ECEDEFFFE4C843301ED96200FF932DD96200FF932D4D5056DBDDE2D96200FF932D4D5056DBDDE2BB5400FF932D4D5056DBDDE28A6C00F1CD00074E7669C7FA724334D794766B6E76A4A8B2'],
    ['honey', '蜂蜜', '暖调', 'accent',
        'FFFCF5181716FFFCF521201FFFF4DF2E291ED6D4CE504F4EE8E5DF41403FF0EFEF333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716B6D70A3A6AA9A5600FFC14FC51229FF888E63656BAEAFB5' +
        '744500FFBB5BFFECC743361DBB7200FFB131074E7669C7FA418E2480D848A37E00FFDC28A45B2FF69C669F6100FFB131074E7669C7FA397D2080D848724334D79476E41986FF72BC6A6D75A4A8B2'],
    ['berry', '覆盆子', '暖调', 'accent',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '5E6065B1B4BA226D4288DBA8865600FFD071626467A3A6AA915000FFC14FC01228FF838A5F6066AEAFB5' +
        '841240FF8FBEFECEE042212FB71455FF5B9FB71455FF5B9FB26C00FFB131C64F86F69FC9B71455FF5B9FB71455FF66A5925900FFB131A94372F69FC92866446CD1972F6C8799DEFA4D5056DBDDE2'],
    ['spice', '肉桂', '暖调', 'accent',
        'FEFAF7171717FEFAF7202020FBEFE62B2623D5D2CF4F4F4FE7E4E1404040F0EFEF333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716B6D70A3A6AA9A5500FFC14FC51229FF888E63656BAEAFB5' +
        '663F28EFBA94F7E3D53D3027D55F37FF9D73724334D794766B805DA7BE8EA45B2FF69C664D5056DBDDE2A45B2FF69C66607253A7BE8E4D5056DBDDE2886900FFDC28945E71D694AE074E7669C7FA'],
    ['copper', '红铜', '暖调', 'ink',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716B6D70A3A6AA9C5600FFC14FC51229FF838A63656BAEAFB5' +
        '663F28EFBA94F7E3D53D3027A45B2FF69C66A45B2FF69C66008FB528D5FE797D85A4A8B2A45B2FF69C66A45B2FF69C66007A9A28D5FE4D5056DBDDE2896B00F1CD002866446CD197965E72D694AE'],
    ['grapefruit', '西柚', '暖调', 'ink',
        'FFF9FA181618FFF9FA211F21FFECEF2E2427D6D1D2504E50E8E3E4413F41F0EFEF333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716A6D6FA3A6AA9A5500FFC14FC51229FF878D63656BAEAFB5' +
        '242529ECEDEFFFDEE2432C31E73259FF667FE73259FF667FA17E00F1CD00E73259FF667F4D5056DBDDE2D92F54FF6E85886A00F1CD00204BFF769CFF007F5D46E6A04D5056DBDDE2B6512FFF9D73'],
    ['charcoal', '炭笔', '低彩', 'ink',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD071696B6EA3A6AA995500FFC14FC51229FF838A63656BAEAFB5' +
        '242529ECEDEFE2E4E72E31344D5056DBDDE24D5056DBDDE2797D85A4A8B2797D85A4A8B24D5056DBDDE24D5056DBDDE2856733D2B475686B72A4A8B2935C6FD694AE2866446CD197724334D79476'],
    ['linen', '亚麻', '低彩', 'ink',
        'FEFCF9181818FEFCF9212121FCF6EC2D2A26D5D4D1505050E7E5E3414141F0EFEF333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716B6D70A3A6AA9A5600FFC14FC51229FF8A9063656BAEAFB5' +
        '624F37ECD2A9FBF0DF40392E947239D2B475947239D2B4754D5056DBDDE27C7D6DBABBA7724334D79476886834D2B4754D5056DBDDE233769399DEFA724334D79476607253A7BE8E945D70D694AE'],
    ['fog', '雾灰', '低彩', 'ink',
        'FBFCFC161719FBFCFC1F2023F3F5F627292DD3D4D44E4F51E4E5E53F4043EFEFEF333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716B6D70A3A6AA9A5500FFC14FC51229FF888E63656BAEAFB5' +
        '404348D6D8DFEAEDF134363B367D9B99DEFA797D85A4A8B29D6377D694AE4D5056DBDDE2367D9B99DEFA6A6D75A4A8B2945D70D694AE33759299DEFA4D5056DBDDE2886834D2B475607253A7BE8E'],
    ['moss', '苔藓', '低彩', 'accent',
        'FAFCF9161818FAFCF91F2121F0F5EC262A26D2D4D14E5050E4E5E33F4141EFEFEF333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716B6D70A3A6AA9A5500FFC14FC51229FF898F63656BAEAFB5' +
        '45543BCBDEB3E5EEDE30372E6B805DA7BE8E947239D2B4752866446CD1976B805DA7BE8E4D5056DBDDE2607253A7BE8E886834D2B4752866446CD197945D70D694AE4D5056DBDDE233759299DEFA'],
    ['cocoa', '可可', '低彩', 'accent',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '626469B1B4BA23724588DBA8875600FFD071676A6CA3A6AA965400FFC14FC51229FF838A63646AAEAFB5' +
        '512F24E7B496EFDED6372C28724334D79476724334D79476947239D2B475827576B5A9AA724334D79476724334D79476836532D2B475905A6DD694AE4D5056DBDDE25C6E50A7BE8E074E7669C7FA'],
    ['ash', '藕灰', '低彩', 'ink',
        'FCFBFB171718FCFBFB202022F6F3F32A282AD4D3D34F4F50E5E4E4404042EFEFEF333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716A6D70A3A6AA9A5500FFC14FC51229FF888E63656BAEAFB5' +
        '754958E1B5C4F3E1E73A2F34827576B5A9AA9D6377D694AE4D5056DBDDE29D6377D694AE932459EB70A4935D70D694AE4D5056DBDDE275696AB5A9AA866834D2B47533759299DEFA932459EC79A9'],
    ['poster', '海报', '多彩', 'ink',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '5E6065B1B4BA226D4288DBA8865600FFD071626467A3A6AA915000FFC14FC01128FF838A5F6066AEAFB5' +
        '153FDD92AEFFCEDAFF2029454D5056DBDDE2204BFF769CFFE51986FF72BC987800F1CD00204BFF769CFF204BFF769CFFD2177BFF72BC7D6100FFDC284D5056DBDDE2A94C00FF932D00727D34E2EC'],
    ['candy', '糖果', '多彩', 'accent',
        'FFF8FB181618FFF8FB211E22FFE8F32E212AD6D0D3504D50E8E2E4413F42F0EFEF333436' +
        '626469B1B4BA23724588DBA8875600FFD071686A6DA3A6AA965400FFC14FC51229FF878D63646AAEAFB5' +
        'A20660FF92C9FFD6EC432737008E9B34E2ECE51986FF72BC367D9B99DEFAD05E36FF9D73B71455FF5B9FDD1882FF72BC31728E99DEFAB1502EFF9D73007D5B46E6A0856700FFDC28204BFF769CFF'],
    ['tropic', '热带', '多彩', 'accent',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716C6E71A3A6AA9D5700FFC14FC51229FF838A63656BAEAFB5' +
        '2A6410A4E978DFF6CD2C3D22A58000FFDC28418E2480D848E73259FF667F0090B628D5FE2866446CD1973A7F2080D848DF3056FF6B838B6C00FFDC28007B9C28D5FEBB5400FF932D2866446CD197'],
    ['blocks', '积木', '多彩', 'ink',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716C6E71A3A6AA9D5700FFC14FC51229FF838A63656BAEAFB5' +
        '242529ECEDEFFFF7C4433D1B204BFF769CFFA58000FFDC28204BFF769CFFB50C4CFF55984D5056DBDDE2B50C4CFF66A2204BFF769CFF8B6C00FFDC282866446CD1974D5056DBDDE20077BF40B9FF'],
    ['neon', '霓虹', '多彩', 'accent',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716C6E71A3A6AA9D5700FFC14FC51229FF848A63656BAEAFB5' +
        '456300D2FF51F2FDC839421EE51986FF72BC0090B628D5FE6D9100C1F629204BFF769CFFE51986FF72BCE51986FF72BC007B9C28D5FE5C7A00C1F629204BFF769CFFBB5400FF932D00825E46E6A0'],
    ['pencil', '彩铅', '多彩', 'ink',
        'FFFFFF141516FFFFFF1C1D1FF4F4F4262628D6D6D64C4C4EE8E8E83D3E3FF0F0F0333436' +
        '62656AB1B4BA23724588DBA8875600FFD0716C6E71A3A6AA9D5700FFC14FC51229FF838A63656BAEAFB5' +
        '242529ECEDEFFBF0DF40392E6B805DA7BE8ED66037FF9D73008ADD40B9FFC64F86F69FC9724334D79476617455A7BE8EB9532FFF9D730077BF40B9FFBB4A7EF69FC9A16200FFB131724334D79476'],
];

export const palettePresets: readonly PalettePreset[] = Object.freeze(rows.map(
    ([id, name, group, highlight, pairs], index) => {
        function decode(mode: 0 | 1): PaletteColors {
            const colors = { ...common[mode] } as PaletteColors;
            columns.forEach((role, i) => {
                const start = i * 12 + mode * 6;
                colors[role] = '#' + pairs.slice(start, start + 6);
            });
            colors.highlight = colors[highlight];
            colors.ring = colors.inner = colors.meter;
            colors.outer = colors.short;
            return Object.freeze(colors);
        }
        return Object.freeze({ id, no: index + 1, name, group, light: decode(0), dark: decode(1) });
    },
));
const presets = new Map(palettePresets.map(p => [p.id, p]));

export function defaultPaletteProfile(): PaletteProfile {
    return { v: 1, rev: 0, activeId: defaultId, items: [] };
}

// Accept only plain JSON data properties. Avoid getters, inherited fields, symbols,
// hidden metadata and generic object merging at the host/editor boundary.
function dataProperty(value: object, key: string | number): boolean {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return !!descriptor?.enumerable && Object.hasOwn(descriptor, 'value');
}

function fields(value: unknown, allowed: readonly string[], partial = false): value is Record<string, unknown> {
    if (!value || typeof value !== 'object') { return false; }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) { return false; }
    const keys = Reflect.ownKeys(value);
    return (partial || keys.length === allowed.length) && keys.every(key =>
        typeof key === 'string' && allowed.includes(key) && dataProperty(value, key));
}

function overrides(value: unknown, original: PaletteColors): PaletteOverrides | undefined {
    if (!fields(value, paletteEditableRoles, true)) { return; }
    const result: PaletteOverrides = {};
    // Fixed order also makes equality independent of JSON property order.
    for (const role of paletteEditableRoles) {
        if (!Object.hasOwn(value, role)) { continue; }
        const raw = value[role];
        if (typeof raw !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(raw)) { return; }
        const color = raw.toUpperCase();
        // A single explicit outer colour applies to both quota periods.
        const matches = role === 'outer'
            ? color === (result.short ?? original.short) && color === (result.week ?? original.week)
            : color === (role === 'ring' || role === 'inner' ? result.meter ?? original.meter : original[role]);
        if (!matches) { result[role] = color; }
    }
    return result;
}

export function paletteRawColors(
    draft: PaletteDraft, mode: PaletteMode, period: 'short' | 'week' = 'short',
): PaletteColors {
    const original = (presets.get(draft.base) ?? presets.get(defaultId)!)[mode];
    const edits = overrides(draft[mode], original) ?? {};
    const colors = { ...original, ...edits };
    colors.ring = edits.ring ?? colors.meter;
    colors.inner = edits.inner ?? colors.meter;
    colors.outer = edits.outer ?? colors[period];
    return colors;
}

function parseDraft(input: Record<string, unknown>): PaletteDraft | undefined {
    const { base } = input;
    if (typeof base !== 'string') { return; }
    const original = presets.get(base);
    if (!original) { return; }
    const light = overrides(input.light, original.light);
    const dark = overrides(input.dark, original.dark);
    if (light && dark) { return { base, light, dark }; }
}

function customId(value: unknown): value is string {
    return typeof value === 'string' && /^u-[a-z0-9]{8,40}$/.test(value);
}

function revision(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function nameKey(name: string): string {
    return name.normalize('NFKC').toLowerCase().replace(/ +/g, ' ');
}

const reservedNames = new Set(palettePresets.flatMap(p => [
    p.name, p.id, String(p.no).padStart(2, '0') + ' ' + p.name,
]));

function namedDraft(input: Record<string, unknown>): Omit<PaletteItem, 'id'> | undefined {
    const { name } = input;
    if (typeof name !== 'string' || name.length > 32 || name !== name.trim()
        || !/^[\p{L}\p{N} _-]+$/u.test(name) || !/[\p{L}\p{N}]/u.test(name)
        || /\p{Default_Ignorable_Code_Point}/u.test(name)
        || /^(?:__proto__|prototype|constructor)$/.test(nameKey(name))) { return; }
    const draft = parseDraft(input);
    if (draft) { return { name, ...draft }; }
}

const draftKeys = ['base', 'light', 'dark'];
function parseItem(value: unknown): PaletteItem | undefined {
    if (!fields(value, ['id', 'name', ...draftKeys]) || !customId(value.id)) { return; }
    const draft = namedDraft(value);
    if (draft) { return { id: value.id, ...draft }; }
}

function fits(text: string, limit: number): boolean {
    return text.length <= limit && new TextEncoder().encode(text).length <= limit;
}

export function parsePaletteProfile(input: unknown): PaletteProfile | undefined {
    if (!fields(input, ['v', 'rev', 'activeId', 'items']) || input.v !== 1) { return; }
    const { rev, activeId, items } = input;
    if (!revision(rev) || typeof activeId !== 'string' || !Array.isArray(items)
        || items.length > 32 || Object.getPrototypeOf(items) !== Array.prototype
        || Reflect.ownKeys(items).length !== items.length + 1) { return; }
    const profile: PaletteProfile = { v: 1, rev, activeId, items: [] };
    const names = new Set(reservedNames);
    const ids = new Set(presets.keys());
    for (let i = 0; i < items.length; i++) {
        if (!dataProperty(items, i)) { return; }
        const item = parseItem(items[i]);
        if (!item || ids.has(item.id) || names.has(nameKey(item.name))) { return; }
        ids.add(item.id);
        names.add(nameKey(item.name));
        profile.items.push(item);
    }
    if (ids.has(activeId) && fits(JSON.stringify(profile), 65536)) { return profile; }
}

function builtinView(base: string, rev: number): PaletteView {
    return { rev, activeId: base, base, light: {}, dark: {} };
}

export function parsePaletteView(value: unknown): PaletteView | undefined {
    if (fields(value, ['rev', 'activeId', ...draftKeys]) && revision(value.rev)) {
        const { activeId, rev } = value;
        const draft = parseDraft(value);
        if (draft && (customId(activeId) || (activeId === draft.base
            && !Object.keys(draft.light).length && !Object.keys(draft.dark).length))) {
            return { rev, activeId, ...draft };
        }
    }
}

export function normalizePaletteView(value: unknown): PaletteView {
    return parsePaletteView(value) ?? builtinView(defaultId, 0);
}

export function paletteView(profile: PaletteProfile): PaletteView {
    const { rev, activeId } = profile;
    if (presets.has(activeId) && revision(rev)) { return builtinView(activeId, rev); }
    const item = profile.items.find(candidate => candidate.id === activeId);
    return normalizePaletteView(item && { rev, activeId, base: item.base, light: item.light, dark: item.dark });
}

/** The caller compares rev under its storage lock. Never edit the last confirmed state. */
export function mutatePalette(profile: PaletteProfile, change: unknown): PaletteProfile | undefined {
    const next = parsePaletteProfile(profile);
    if (!next || !fields(change, ['op', 'id', 'item', 'apply'], true)) { return; }
    if (change.op === 'save' && fields(change, ['op', 'item', 'apply']) && typeof change.apply === 'boolean') {
        const item = parseItem(change.item);
        if (!item) { return; }
        const index = next.items.findIndex(entry => entry.id === item.id);
        if (index < 0) {
            next.items.push(item);
        } else {
            const old = next.items[index];
            const changed = old.base !== item.base || JSON.stringify(old.light) !== JSON.stringify(item.light)
                || JSON.stringify(old.dark) !== JSON.stringify(item.dark);
            // Renames must preserve both modes. An edit of the live item is also an apply.
            if (changed && (old.name !== item.name || (item.id === next.activeId && !change.apply))) { return; }
            next.items[index] = item;
        }
        if (change.apply) { next.activeId = item.id; }
    } else if (fields(change, ['op', 'id']) && typeof change.id === 'string') {
        if (change.op === 'apply') {
            next.activeId = change.id;
        } else if (change.op === 'delete') {
            const index = next.items.findIndex(item => item.id === change.id);
            if (index < 0 || change.id === next.activeId) { return; }
            next.items.splice(index, 1);
        } else { return; }
    } else { return; }
    next.rev++;
    return parsePaletteProfile(next);
}

/** A transfer contains just one named draft. No identity, preferences or revision. */
export function parsePaletteFile(text: string): Omit<PaletteItem, 'id'> | undefined {
    // Bound nesting before parsing. Only names may need Unicode escapes. All keys,
    // IDs and hex colours must be literal ASCII, and no accepted string contains ':'.
    if (typeof text !== 'string' || !fits(text, 8192) || text.includes('[')
        || text.split('{').length !== 4 || !/"v"\s*:\s*1\s*[,}]/.test(text)
        || text.replace(/"name"\s*:\s*"[^"]*"/, '').includes('\\')) { return; }
    let input: unknown;
    try { input = JSON.parse(text); } catch { return; }
    if (!fields(input, ['v', 'name', ...draftKeys]) || input.v !== 1) { return; }
    const draft = namedDraft(input);
    if (!draft) { return; }
    // Count before removing redundant overrides. JSON.parse collapses repeated keys.
    const count = 5 + Object.keys(input.light as object).length + Object.keys(input.dark as object).length;
    if (text.split(':').length === count + 1) { return draft; }
}

export function exportPaletteFile(item: PaletteItem): string {
    if (item && ['name', ...draftKeys].every(key => dataProperty(item, key))) {
        const { name, base, light, dark } = item;
        const draft = namedDraft({ name, base, light, dark });
        if (draft) { return JSON.stringify({ v: 1, ...draft }); }
    }
    throw new TypeError('Invalid palette');
}
