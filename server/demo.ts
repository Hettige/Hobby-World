// The sample RC catalogue. Applied once, and only while DEMO_DATA is on.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { db } from './db.ts';
import { config, root } from './config.ts';

const VERSION = 'rc-1';
export const CATEGORIES = ['RC cars and trucks', 'Drones', 'RC boats and planes', 'RC toys', 'Spare parts', 'Batteries and chargers'];

interface Item {
  no: string; name: string; category: number; model: string; price: number; cost: number; stock: number; reorder: number;
  warranty: number; about: string; details: string;
}
const item = (no: string, name: string, category: number, model: string, price: number, cost: number, stock: number, reorder: number,
  warranty: number, about: string, details: string): Item => ({ no, name, category, model, price, cost, stock, reorder, warranty, about, details });

export const PRODUCTS: Item[] = [
  item('RC-1001', 'Rock crawler 1:10 4WD', 0, 'TRX-4', 98500, 79000, 4, 2, 6, 'A slow, powerful four-wheel-drive crawler for rocks, roots and garden trails.',
    'Scale: 1:10\nDrive: 4WD\nIn the box: car, transmitter, battery, charger\nSuitable for: ages 14+'),
  item('RC-1002', 'Off-road monster truck 1:16', 0, 'MT-16', 32500, 24000, 7, 3, 3, 'A sturdy truck with soft suspension for gravel, grass and jumps.',
    'Scale: 1:16\nDrive: 4WD\nIn the box: truck, transmitter, battery, USB charger\nSuitable for: ages 8+'),
  item('RC-1003', 'Drift car 1:14', 0, 'D14', 18900, 12500, 9, 3, 1, 'A road car built to slide, with hard drift tyres for smooth floors and tarmac.',
    'Scale: 1:14\nDrive: 4WD\nIn the box: car, transmitter, spare tyres, charger\nSuitable for: ages 10+'),
  item('RC-1004', 'Classic muscle car 1:10', 0, '1969 Fastback', 42500, 31000, 3, 2, 3, 'A detailed classic body on a road chassis, for driving and display.',
    'Scale: 1:10\nDrive: 4WD\nIn the box: car, transmitter, battery, charger\nSuitable for: ages 14+'),
  item('DR-2001', 'Folding camera drone', 1, 'E88', 24500, 17000, 6, 2, 3, 'A compact folding drone with a camera, made for first flights.',
    'Camera: HD\nFlight time: about 15 minutes\nIn the box: drone, transmitter, battery, spare propellers\nSuitable for: ages 14+'),
  item('DR-2002', 'GPS drone 4K', 1, 'F11 Pro', 68000, 52000, 2, 2, 6, 'A GPS drone with return-to-home and a stabilised 4K camera.',
    'Camera: 4K\nFlight time: about 25 minutes\nIn the box: drone, transmitter, battery, charger, carry case'),
  item('DR-2003', 'White camera quadcopter', 1, 'P3', 54500, 41000, 3, 2, 3, 'A stable quadcopter with landing legs and a gimbal camera.',
    'Camera: Full HD\nFlight time: about 20 minutes\nIn the box: drone, transmitter, battery, charger'),
  item('BT-3001', 'RC sailing yacht', 2, 'SY-65', 28500, 20000, 4, 2, 1, 'A wind-powered model yacht with radio-controlled rudder and sails.',
    'Hull length: 65 cm\nIn the box: yacht, stand, transmitter\nNeeds: 4 AA batteries'),
  item('PL-3101', 'RC jet plane', 2, 'L-39', 76500, 59000, 2, 1, 1, 'An electric ducted-fan jet for pilots with some flying experience.',
    'Wingspan: 100 cm\nIn the box: airframe, motor, servos\nNeeds: transmitter and LiPo battery (sold separately)'),
  item('TY-3002', 'Remote control robot', 3, 'R7', 6900, 4200, 8, 3, 1, 'A walking, talking robot toy with a simple remote.',
    'Height: 22 cm\nIn the box: robot, remote, USB cable\nSuitable for: ages 5+'),
  item('TX-4001', 'Radio transmitter and receiver', 4, '2.4GHz 8CH', 16500, 11800, 5, 2, 6, 'An eight-channel radio set for cars, boats and aircraft.',
    'Channels: 8\nBand: 2.4 GHz\nIn the box: transmitter, receiver, bind plug'),
  item('SV-4002', 'Metal gear servo', 4, 'MG996R', 1850, 1100, 24, 6, 1, 'A high-torque steering servo with metal gears.',
    'Torque: about 10 kg-cm\nVoltage: 4.8 to 6 V\nIn the box: servo, horns, screws'),
  item('MT-4003', 'Brushless motor', 4, '2212 1400KV', 3900, 2500, 14, 4, 1, 'An outrunner motor for drones and small aircraft.',
    'Rating: 1400 KV\nBattery: 2S to 3S LiPo\nIn the box: motor, mount, propeller adapter'),
  item('SP-7002', 'Drone propeller set', 4, 'P8', 1200, 500, 34, 10, 0, 'Spare propellers for small quadcopters.',
    'Pieces: 4 (2 clockwise, 2 anticlockwise)\nCheck your drone arm and shaft size before ordering'),
  item('SP-7001', 'LiPo battery pack', 5, '3.7V 1000mAh', 1900, 1200, 5, 6, 1, 'A light rechargeable pack for small models.',
    'Voltage: 3.7 V\nCapacity: 1000 mAh\nUse only with a LiPo charger'),
];
/** Items of the first sample catalogue that an RC shop does not sell. */
const DROPPED = ['GM-4001', 'GM-4002', 'GM-4003', '356938035643809', '490154203237518', 'AC-6001', 'AC-6002', 'AC-6003', 'TY-3001'];
const RENAMED = { 'RC cars': CATEGORIES[0], Toys: CATEGORIES[3], 'Spares and batteries': CATEGORIES[4] };

async function addPhotos() {
  const list = JSON.parse(fs.readFileSync(path.join(root, 'server', 'demo-images', 'photos.json'), 'utf8'));
  fs.mkdirSync(config.uploadDir, { recursive: true });
  for (const [itemNo, photos] of Object.entries<any[]>(list)) {
    const p = await db.one('SELECT id, image FROM products WHERE item_no=? AND active=1', [itemNo]);
    if (!p || p.image) continue;
    for (const [n, photo] of photos.entries()) {
      const name = `${crypto.randomUUID()}.webp`;
      fs.copyFileSync(path.join(root, 'server', 'demo-images', photo.file), path.join(config.uploadDir, name));
      await db.run('INSERT INTO product_images (product_id,file,credit,source,position) VALUES (?,?,?,?,?)',
        [p.id, name, `${photo.author} (${photo.licence})`.slice(0, 200), photo.source.slice(0, 300), n]);
      if (!n) await db.run('UPDATE products SET image=? WHERE id=?', [name, p.id]);
    }
  }
}

export async function applyCatalogue() {
  if ((await db.one(`SELECT value FROM settings WHERE name='catalogue'`))?.value === VERSION) return;
  for (const [from, to] of Object.entries(RENAMED))
    if (!(await db.one('SELECT id FROM categories WHERE name=?', [to]))) await db.run('UPDATE categories SET name=? WHERE name=?', [to, from]);
  for (const name of CATEGORIES) await db.run('INSERT IGNORE INTO categories (name) VALUES (?)', [name]);
  // Kept on past bills, but no longer sold.
  await db.run('UPDATE products SET active=0, published=0 WHERE item_no IN (?)', [DROPPED]);
  await db.run('DELETE FROM categories WHERE name NOT IN (?) AND id NOT IN (SELECT category_id FROM products)', [CATEGORIES]);
  for (const p of PRODUCTS) {
    const category = (await db.one('SELECT id FROM categories WHERE name=?', [CATEGORIES[p.category]]))!.id;
    const values = { name: p.name, category_id: category, model: p.model, description: p.about, details: p.details };
    const found = await db.one('SELECT id FROM products WHERE item_no=?', [p.no]);
    if (found) await db.run('UPDATE products SET ? WHERE id=?', [values, found.id]);
    else await db.run('INSERT INTO products SET ?', [{ ...values, item_no: p.no, price: p.price, cost: p.cost, stock: p.stock,
      reorder_level: p.reorder, warranty_months: p.warranty }]);
  }
  await addPhotos();
  // Obviously fake payment details, so the transfer flow can be tried. The owner replaces them.
  const demo = { bankName: 'DEMO BANK - do not pay', accountName: 'R/C Hobby World', accountNumber: '000-000-000', bankBranch: 'Sample',
    whatsapp: '94700000000', deliveryFee: '500' };
  for (const [name, value] of Object.entries(demo))
    await db.run(`INSERT INTO settings VALUES (?,?) ON DUPLICATE KEY UPDATE value=IF(value='' OR value='0', VALUES(value), value)`, [name, value]);
  await db.run(`REPLACE INTO settings VALUES ('catalogue',?)`, [VERSION]);
}
