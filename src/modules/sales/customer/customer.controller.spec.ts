import { CustomerController } from './customer.controller';
import { CustomerService } from './customer.service';
import { SaveCustomerDto } from './dto/save-customer.dto';
import { CustomerPayload } from './types/customer-api.types';

const CUS_ID = '019c6f6c-be87-7a11-8905-36092c46e101';
const AREA_ID = '019c6f6c-be87-7a11-8905-36092c46e103';
const GROUP_ID = '019c6f6c-be87-7a11-8905-36092c46e104';

const PAYLOAD = { cusId: CUS_ID, cusName: 'Ravi Stores' } as CustomerPayload;

const dto = (overrides: Partial<SaveCustomerDto> = {}): SaveCustomerDto => ({
  cusName: 'Ravi Stores',
  cusStateName: 'Tamil Nadu',
  cusStateCode: '33',
  cusAreaId: AREA_ID,
  cusGroupId: GROUP_ID,
  cusPriceLevelId: 1,
  ...overrides,
});

describe('CustomerController', () => {
  let service: { save: jest.Mock; getById: jest.Mock; softDelete: jest.Mock; assertSaveRight: jest.Mock };
  let controller: CustomerController;

  beforeEach(() => {
    service = {
      save: jest.fn().mockResolvedValue(PAYLOAD),
      getById: jest.fn().mockResolvedValue(PAYLOAD),
      softDelete: jest.fn().mockResolvedValue({ cusId: CUS_ID, deleted: true }),
      assertSaveRight: jest.fn().mockResolvedValue(undefined),
    };
    controller = new CustomerController(service as unknown as CustomerService, { publish: jest.fn() } as never);
  });

  it('words a save without cusId as a create', async () => {
    const body = dto();

    await expect(controller.save(body, {})).resolves.toEqual({
      success: true,
      message: 'Customer created successfully',
      data: PAYLOAD,
    });
    expect(service.save).toHaveBeenCalledWith(body);
  });

  it('words a save with cusId as an update', async () => {
    await expect(controller.save(dto({ cusId: CUS_ID }), {})).resolves.toMatchObject({
      message: 'Customer updated successfully',
    });
  });

  it('words a link create (cusLinkLedId, no cusId) as a create', async () => {
    await expect(controller.save(dto({ cusLinkLedId: CUS_ID }), {})).resolves.toMatchObject({
      message: 'Customer created successfully',
    });
  });

  it('checks the menu-10 create right for a create, edit for an update, before saving (masters batch 12-01)', async () => {
    await controller.save(dto(), {});
    await controller.save(dto({ cusId: CUS_ID }), {});
    // A link create is a create: it adds a customer.
    await controller.save(dto({ cusLinkLedId: CUS_ID }), {});
    expect(service.assertSaveRight.mock.calls).toEqual([[true], [false], [true]]);
    expect(service.assertSaveRight.mock.invocationCallOrder[0]).toBeLessThan(
      service.save.mock.invocationCallOrder[0],
    );
  });

  it('saves nothing when the right is refused', async () => {
    service.assertSaveRight.mockRejectedValue(new Error('403'));
    await expect(controller.save(dto(), {})).rejects.toThrow('403');
    expect(service.save).not.toHaveBeenCalled();
  });

  it('wraps a single customer', async () => {
    await expect(controller.getById(CUS_ID)).resolves.toEqual({
      success: true,
      message: 'Customer fetched successfully',
      data: PAYLOAD,
    });
    expect(service.getById).toHaveBeenCalledWith(CUS_ID);
  });

  it('wraps a delete', async () => {
    await expect(controller.remove(CUS_ID)).resolves.toEqual({
      success: true,
      message: 'Customer deleted successfully',
      data: { cusId: CUS_ID, deleted: true },
    });
    expect(service.softDelete).toHaveBeenCalledWith(CUS_ID);
  });
});
